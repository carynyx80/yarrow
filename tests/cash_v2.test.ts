// Payment links and scheduled payouts, against Postgres with real Groth16 proofs.
import { describe, it, expect, beforeAll } from "vitest";
import * as snarkjs from "snarkjs";
import { privateKeyToAccount, generatePrivateKey } from "viem/accounts";
import { secp256k1 } from "@noble/curves/secp256k1";
import { db, migrate } from "../apps/api/src/db";
import * as pool from "../apps/api/src/pool";
import * as stealthApi from "../apps/api/src/stealth";
import { listPayouts, listDuePayouts, confirmPayout } from "../apps/api/src/payouts";
import { newNote, commitmentHex, nullifierHashHex, type Note } from "../packages/notes/src/note";
import { MerkleTree } from "../packages/notes/src/tree";
import { withdrawInput } from "../packages/notes/src/witness";
import { newStealthKeys, metaAddress, generateStealth, checkAnnouncement } from "../packages/notes/src/stealth";
import { COMPANY_WALLET } from "../packages/shared/src/params";
import { payLinkMessage, payLinkManageKey, MAX_SCHEDULE_DELAY_SEC, type PayLinkAction } from "../packages/shared/src/cash_v2";
import { toHex32 } from "../packages/notes/src/field";

const now = () => Math.floor(Date.now() / 1000);
const hex = (b: Uint8Array) => "0x" + Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
const nonce = () => hex(crypto.getRandomValues(new Uint8Array(16))).slice(2);

const keys = newStealthKeys();
const meta = metaAddress(keys, "yarrow");
const manager = privateKeyToAccount(payLinkManageKey(keys.spend, keys.view));
const owner = manager.address.toLowerCase();
async function signed<A extends PayLinkAction>(a: A, acct = manager) {
  const issuedAt = now();
  return { issuedAt, signature: await acct.signMessage({ message: payLinkMessage(a, issuedAt, "Yarrow") }) };
}

let notes: Note[] = [];
let tree: MerkleTree;
const fee = pool.minimumFee(10_000_000n);
async function proveFor(i: number, recipient: string) {
  const p = tree.path(i);
  const { proof } = await snarkjs.groth16.fullProve(withdrawInput(notes[i], p, recipient, COMPANY_WALLET, fee), "public/zk/withdraw.wasm", "public/zk/withdraw_final.zkey");
  return { denomId: 1, proof, root: toHex32(p.root), nullifierHash: nullifierHashHex(notes[i]), recipient, fee: fee.toString() };
}

beforeAll(async () => {
  await db.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
  await migrate();
  notes = Array.from({ length: 6 }, () => newNote(4663, COMPANY_WALLET, 1));
  for (let i = 0; i < notes.length; i++) {
    await db.query("INSERT INTO deposits (denom_id, leaf_index, commitment, tx_hash) VALUES (1,$1,$2,$3)", [i, commitmentHex(notes[i]), toHex32(BigInt(i + 1))]);
    notes[i].leafIndex = i;
  }
  await pool.loadTrees();
  tree = new MerkleTree(pool.leaves(1, 0, 100).map(BigInt));
});

describe("payment links", { timeout: 120000 }, () => {
  it("creates, fetches, lists and revokes with the link key; rejects bad input", async () => {
    const base = { action: "create" as const, owner, meta, label: "Rent — March", denom: 1, expiresInHours: 24, oneTime: false, nonce: nonce() };
    const link = await stealthApi.createLink({ owner, meta, label: base.label, denomId: 1, expiresInHours: 24, oneTime: false, nonce: base.nonce, ...(await signed(base)) });
    expect(link.id).toMatch(/^[1-9A-HJ-NP-Za-km-z]{8,16}$/);
    // replaying the same signed request does not create a second link
    await expect(stealthApi.createLink({ owner, meta, label: base.label, denomId: 1, expiresInHours: 24, oneTime: false, nonce: base.nonce, ...(await signed(base)) })).rejects.toMatchObject({ code: "DUPLICATE" });

    const pub = await stealthApi.getLink(link.id);
    expect(pub).toMatchObject({ status: "active", meta, label: "Rent — March", denomId: 1, oneTime: false });
    expect(JSON.stringify(pub)).not.toContain(owner);

    // bad denomination (not a pool size)
    const badD = { ...base, denom: 7, nonce: nonce() };
    await expect(stealthApi.createLink({ owner, meta, denomId: 7, label: base.label, expiresInHours: 24, nonce: badD.nonce, ...(await signed(badD)) })).rejects.toMatchObject({ code: "NO_DENOMINATION" });
    // tampered field: signature no longer matches
    const t = { ...base, nonce: nonce() };
    await expect(stealthApi.createLink({ owner, meta, label: "Something else", denomId: 1, expiresInHours: 24, nonce: t.nonce, ...(await signed(t)) })).rejects.toMatchObject({ code: "BAD_SIGNATURE" });
    // bad meta-address
    await expect(stealthApi.createLink({ owner, meta: "st:yarrow:1:abc", nonce: nonce(), issuedAt: now(), signature: "0x" })).rejects.toMatchObject({ code: "BAD_META" });
    // one-time requires an amount
    const ot = { ...base, denom: 0, oneTime: true, nonce: nonce() };
    await expect(stealthApi.createLink({ owner, meta, label: base.label, expiresInHours: 24, oneTime: true, nonce: ot.nonce, ...(await signed(ot)) })).rejects.toMatchObject({ code: "ONE_TIME_NEEDS_AMOUNT" });

    // listing needs the link key
    const list = await stealthApi.listLinks({ owner, ...(await signed({ action: "list", owner })) });
    expect(list.map((l) => l.id)).toContain(link.id);
    const stranger = privateKeyToAccount(generatePrivateKey());
    await expect(stealthApi.listLinks({ owner, ...(await signed({ action: "list", owner }, stranger)) })).rejects.toMatchObject({ code: "BAD_SIGNATURE" });
    const old = now() - 3600;
    await expect(stealthApi.listLinks({ owner, issuedAt: old, signature: await manager.signMessage({ message: payLinkMessage({ action: "list", owner }, old, "Yarrow") }) })).rejects.toMatchObject({ code: "STALE_SIGNATURE" });

    // a stranger cannot revoke; the owner can
    const so = stranger.address.toLowerCase();
    await expect(stealthApi.revokeLink({ owner: so, id: link.id, ...(await signed({ action: "revoke", owner: so, id: link.id }, stranger)) })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await stealthApi.revokeLink({ owner, id: link.id, ...(await signed({ action: "revoke", owner, id: link.id })) });
    const after = await stealthApi.getLink(link.id);
    expect(after.status).toBe("revoked");
    expect(after.meta).toBeNull();
  });

  it("is paid through a stealth withdrawal; a one-time link then shows paid without naming the note", async () => {
    const c = { action: "create" as const, owner, meta, label: "Invoice 7", denom: 1, expiresInHours: 0, oneTime: true, nonce: nonce() };
    const { id } = await stealthApi.createLink({ owner, meta, label: "Invoice 7", denomId: 1, oneTime: true, nonce: c.nonce, ...(await signed(c)) });
    const eph = secp256k1.utils.randomPrivateKey();
    const g = generateStealth(meta, eph);
    const stealth = { ephemeralPubKey: g.ephemeralPubKey, viewTag: g.viewTag };

    // an address that does not derive from the link's meta-address is refused, and the note stays unspent
    const other = generateStealth(metaAddress(newStealthKeys(), "yarrow"), eph);
    const wrong = await proveFor(0, other.stealthAddress);
    await expect(pool.withdraw({ ...wrong, stealth: { ephemeralPubKey: other.ephemeralPubKey, viewTag: other.viewTag }, payLink: { id, ephemeralPrivateKey: hex(eph) } })).rejects.toMatchObject({ code: "LINK_MISMATCH" });
    expect((await db.query("SELECT 1 FROM spent_nullifiers WHERE nullifier_hash=$1", [wrong.nullifierHash])).rowCount).toBe(0);

    const body = await proveFor(0, g.stealthAddress);
    const r = await pool.withdraw({ ...body, stealth, payLink: { id, ephemeralPrivateKey: hex(eph) } });
    expect(r.creditId).toBeTruthy();
    const pub = await stealthApi.getLink(id);
    expect(pub.status).toBe("paid");
    expect(JSON.stringify(pub)).not.toContain(body.nullifierHash);
    expect(JSON.stringify(pub)).not.toContain(g.stealthAddress);
    // the receiver finds it with the existing scan
    const anns = await stealthApi.announcements(0, 100);
    expect(anns.some((a) => checkAnnouncement(keys, a.ephemeral_pub_key, a.view_tag, a.stealth_address))).toBe(true);
    // a second payment to a paid one-time link is refused
    const eph2 = secp256k1.utils.randomPrivateKey(), g2 = generateStealth(meta, eph2);
    const b2 = await proveFor(1, g2.stealthAddress);
    await expect(pool.withdraw({ ...b2, stealth: { ephemeralPubKey: g2.ephemeralPubKey, viewTag: g2.viewTag }, payLink: { id, ephemeralPrivateKey: hex(eph2) } })).rejects.toMatchObject({ code: "LINK_PAID" });
  });
});

describe("scheduled payouts", { timeout: 120000 }, () => {
  it("spends the nullifier now and holds the payout until not_before", async () => {
    const to = privateKeyToAccount(generatePrivateKey()).address.toLowerCase();
    const body = await proveFor(2, to);
    await expect(pool.withdraw({ ...body, delaySeconds: MAX_SCHEDULE_DELAY_SEC + 1 })).rejects.toMatchObject({ code: "DELAY_TOO_LONG" });
    await expect(pool.withdraw({ ...body, delaySeconds: -5 })).rejects.toMatchObject({ code: "BAD_DELAY" });
    expect((await db.query("SELECT 1 FROM spent_nullifiers WHERE nullifier_hash=$1", [body.nullifierHash])).rowCount).toBe(0);

    const delay = 5 * 3600;
    const r = await pool.withdraw({ ...body, delaySeconds: delay });
    expect(r.payoutId).toBeTruthy();
    const nb = new Date(r.notBefore!).getTime();
    expect(Math.abs(nb - (Date.now() + delay * 1000))).toBeLessThan(60_000);
    // nullifier is spent immediately
    expect((await db.query("SELECT 1 FROM spent_nullifiers WHERE nullifier_hash=$1", [body.nullifierHash])).rowCount).toBe(1);
    await expect(pool.withdraw({ ...body, delaySeconds: delay })).rejects.toMatchObject({ code: "AlreadySpent" });
    // not due yet: absent from the due queue, flagged in the operator list, and the operator cannot record it
    expect((await listDuePayouts()).map((p) => p.id)).not.toContain(r.payoutId);
    const row = (await listPayouts()).find((p) => p.id === r.payoutId)!;
    expect(row.due).toBe(false);
    expect(row.not_before).toBeTruthy();
    await expect(confirmPayout(r.payoutId!, toHex32(999n))).rejects.toMatchObject({ code: "NOT_DUE" });
    expect(await pool.jobStatus(body.nullifierHash)).toMatchObject({ status: "scheduled", mode: "direct" });

    // once not_before passes, it becomes due
    await db.query("UPDATE payouts SET not_before = now() - interval '1 second' WHERE id=$1", [r.payoutId]);
    expect((await listDuePayouts()).map((p) => p.id)).toContain(r.payoutId);
    expect((await pool.jobStatus(body.nullifierHash)).status).toBe("awaiting_operator");
  });

  it("refuses a delay on a stealth withdrawal and keeps immediate payouts due", async () => {
    const g = generateStealth(meta);
    const b = await proveFor(3, g.stealthAddress);
    await expect(pool.withdraw({ ...b, stealth: { ephemeralPubKey: g.ephemeralPubKey, viewTag: g.viewTag }, delaySeconds: 3600 })).rejects.toMatchObject({ code: "SCHEDULE_DIRECT_ONLY" });
    const to = privateKeyToAccount(generatePrivateKey()).address.toLowerCase();
    const r = await pool.withdraw(await proveFor(4, to));
    expect(r.notBefore).toBeNull();
    expect((await listDuePayouts()).map((p) => p.id)).toContain(r.payoutId);
  });
});
