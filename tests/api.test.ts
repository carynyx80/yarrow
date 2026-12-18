// Integration tests of the ledger server against Postgres (chain transfer checks are bypassed by seeding rows).
import { describe, it, expect, beforeAll } from "vitest";
process.env.DATABASE_URL = "postgres://cairn:cairn@localhost:5432/cairn_test";
process.env.SAFE_SETUP_FEE_RAW = "0";
import * as snarkjs from "snarkjs";
import { privateKeyToAccount, generatePrivateKey } from "viem/accounts";
import { db, migrate } from "../apps/api/src/db";
import * as pool from "../apps/api/src/pool";
import * as safe from "../apps/api/src/safe";
import * as stealthApi from "../apps/api/src/stealth";
import { verifyChain } from "../apps/api/src/ledger";
import { newNote, commitmentHex, nullifierHashHex } from "../packages/notes/src/note";
import { MerkleTree } from "../packages/notes/src/tree";
import { withdrawInput } from "../packages/notes/src/witness";
import { newStealthKeys, metaAddress, generateStealth, checkAnnouncement } from "../packages/notes/src/stealth";
import { ownerMessage, stealthClaimMessage } from "../packages/shared/src/messages";
import { COMPANY_WALLET } from "../packages/shared/src/params";
import { buildTree, sign, sweepDigest, rotateDigest, unfreezeDigest, hex } from "../packages/pq/src/wots";
import { toHex32 } from "../packages/notes/src/field";

const USDG = "0x5fc5360d0400a0fd4f2af552add042d716f1d168";
const now = () => Math.floor(Date.now() / 1000);

beforeAll(async () => {
  await db.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
  await migrate();
});

describe("shielded pool", { timeout: 120000 }, () => {
  it("withdraws with a real proof, rejects double spend and tampering, credits stealth", async () => {
    const notes = Array.from({ length: 3 }, () => newNote(4663, COMPANY_WALLET, 1));
    for (let i = 0; i < notes.length; i++) {
      await db.query("INSERT INTO deposits (denom_id, leaf_index, commitment, tx_hash) VALUES (1,$1,$2,$3)", [i, commitmentHex(notes[i]), toHex32(BigInt(i + 1))]);
      notes[i].leafIndex = i;
    }
    await pool.loadTrees();
    const leaves = pool.leaves(1, 0, 100).map(BigInt);
    const t = new MerkleTree(leaves);
    const p = t.path(1);
    expect(toHex32(p.root)).toBe(pool.path(1, 1).root);
    const recipient = privateKeyToAccount(generatePrivateKey()).address.toLowerCase();
    const fee = pool.minimumFee(10_000_000n);
    const { proof } = await snarkjs.groth16.fullProve(withdrawInput(notes[1], p, recipient, COMPANY_WALLET, fee), "public/zk/withdraw.wasm", "public/zk/withdraw_final.zkey");
    const body = { denomId: 1, proof, root: toHex32(p.root), nullifierHash: nullifierHashHex(notes[1]), recipient, fee: fee.toString() };
    await expect(pool.withdraw({ ...body, recipient: "0x00000000000000000000000000000000000000bb" })).rejects.toMatchObject({ code: "InvalidProof" });
    await expect(pool.withdraw({ ...body, fee: (fee + 1n).toString() })).rejects.toMatchObject({ code: "InvalidProof" });
    await expect(pool.withdraw({ ...body, fee: "1" })).rejects.toMatchObject({ code: "FEE_TOO_LOW" });
    const r = await pool.withdraw(body);
    expect(r.amount).toBe((10_000_000n - fee).toString());
    await expect(pool.withdraw(body)).rejects.toMatchObject({ code: "AlreadySpent" });

    // stealth withdrawal of note 2
    const keys = newStealthKeys();
    const g = generateStealth(metaAddress(keys, "cairn"));
    const p2 = t.path(2);
    const { proof: proof2 } = await snarkjs.groth16.fullProve(withdrawInput(notes[2], p2, g.stealthAddress, COMPANY_WALLET, fee), "public/zk/withdraw.wasm", "public/zk/withdraw_final.zkey");
    const r2 = await pool.withdraw({ denomId: 1, proof: proof2, root: toHex32(p2.root), nullifierHash: nullifierHashHex(notes[2]), recipient: g.stealthAddress, fee: fee.toString(), stealth: { ephemeralPubKey: g.ephemeralPubKey, viewTag: g.viewTag } });
    expect(r2.creditId).toBeTruthy();
    const ann = (await stealthApi.announcements(0, 10))[0];
    const sk = checkAnnouncement(keys, ann.ephemeral_pub_key, ann.view_tag, ann.stealth_address)!;
    expect(sk).not.toBeNull();
    const acct = privateKeyToAccount(hex(sk) as `0x${string}`);
    const to = "0x00000000000000000000000000000000000000cc";
    const sig = await acct.signMessage({ message: stealthClaimMessage(acct.address, r2.creditId!, to, "Cairn") });
    const claim = await stealthApi.claim({ stealthAddress: acct.address, creditId: r2.creditId!, to, signature: sig });
    expect(claim.payoutId).toBeTruthy();
    await expect(stealthApi.claim({ stealthAddress: acct.address, creditId: r2.creditId!, to, signature: sig })).rejects.toMatchObject({ code: "ALREADY_CLAIMED" });
  });
});

describe("safe", { timeout: 120000 }, () => {
  it("delays withdrawals, freezes and sweeps with a WOTS+ signature, rotates, unfreezes", async () => {
    const owner = privateKeyToAccount(generatePrivateKey());
    const salt = toHex32(123n);
    const vault = safe.predictVault(owner.address, salt);
    const master = crypto.getRandomValues(new Uint8Array(32));
    const tree = buildTree(master, 4663, vault, 0);
    const signOwner = async (a: Record<string, unknown>) => { const issuedAt = now(); return { issuedAt, signature: await owner.signMessage({ message: ownerMessage(a as never, issuedAt, "Cairn") }) }; };
    const createMsg = { action: "create_vault", vault, owner: owner.address.toLowerCase(), recoveryRoot: hex(tree.root), delay: 3600, userSalt: salt };
    await safe.create({ owner: owner.address, userSalt: salt, recoveryRoot: hex(tree.root), delay: 3600, ...(await signOwner(createMsg)) });
    // seed balance as if a tagged deposit were verified
    await db.query("INSERT INTO vault_balances VALUES ($1,$2,$3)", [vault, USDG, "5000000"]);
    const attacker = "0x00000000000000000000000000000000000000aa";
    const req = await safe.ownerAction("request", { vault, asset: USDG, amount: "5000000", to: attacker,
      ...(await signOwner({ action: "request_withdrawal", vault, nonce: 0, asset: USDG, amount: "5000000", to: attacker })) });
    expect(req.unlockAt - now()).toBeGreaterThanOrEqual(3599);
    await expect(safe.ownerAction("execute", { vault, requestId: 1, ...(await signOwner({ action: "execute_withdrawal", vault, nonce: 1, requestId: 1 })) }))
      .rejects.toMatchObject({ code: "TooEarly" });
    // replayed signature (old nonce) rejected
    await expect(safe.ownerAction("request", { vault, asset: USDG, amount: "1", to: attacker, nonce: 0,
      ...(await signOwner({ action: "request_withdrawal", vault, nonce: 0, asset: USDG, amount: "1", to: attacker })) })).rejects.toMatchObject({ code: "BAD_NONCE" });

    const fresh = "0x00000000000000000000000000000000000000dd";
    const v = await safe.getVault(vault);
    const sig = sign(tree, 0, sweepDigest(4663, vault, 0, BigInt(v.actionNonce), fresh, v.assets));
    // bound to recipient: cannot redirect
    await expect(safe.recoveryAction("sweep", { vault, leaf: 0, signature: hex(sig), newRecipient: attacker })).rejects.toMatchObject({ code: "BadRecoverySignature" });
    const sw = await safe.recoveryAction("sweep", { vault, leaf: 0, signature: hex(sig), newRecipient: fresh });
    expect(sw.moved).toHaveLength(1);
    const after = await safe.getVault(vault);
    expect(after.state).toBe("frozen");
    expect(after.requests[0].status).toBe("cancelled");
    expect(after.balances[0].amount).toBe("0");
    const pay = await db.query("SELECT * FROM payouts WHERE to_address=$1", [fresh]);
    expect(pay.rows[0].amount).toBe("5000000");
    // replay of same signature rejected (nonce advanced)
    await expect(safe.recoveryAction("sweep", { vault, leaf: 0, signature: hex(sig), newRecipient: fresh })).rejects.toBeTruthy();
    // owner cannot request while frozen
    await expect(safe.ownerAction("request", { vault, asset: USDG, amount: "1", to: attacker,
      ...(await signOwner({ action: "request_withdrawal", vault, nonce: 1, asset: USDG, amount: "1", to: attacker })) })).rejects.toMatchObject({ code: "VaultFrozen" });
    // unfreeze requires rotation first
    await expect(safe.recoveryAction("unfreeze", { vault, leaf: 1, signature: hex(sign(tree, 1, unfreezeDigest(4663, vault, 0, 1n))) })).rejects.toMatchObject({ code: "ROTATE_FIRST" });
    const tree1 = buildTree(master, 4663, vault, 1);
    await safe.recoveryAction("rotate", { vault, leaf: 1, signature: hex(sign(tree, 1, rotateDigest(4663, vault, 0, 1n, tree1.root))), newRoot: hex(tree1.root) });
    // old-epoch key no longer works
    await expect(safe.recoveryAction("unfreeze", { vault, leaf: 2, signature: hex(sign(tree, 2, unfreezeDigest(4663, vault, 1, 2n))) })).rejects.toMatchObject({ code: "BadRecoverySignature" });
    await safe.recoveryAction("unfreeze", { vault, leaf: 0, signature: hex(sign(tree1, 0, unfreezeDigest(4663, vault, 1, 2n))) });
    expect((await safe.getVault(vault)).state).toBe("normal");
    expect((await verifyChain(db)).ok).toBe(true);
  });
});
