import { verifyMessage, type Hex } from "viem";
import { brand } from "../../../packages/shared/src/brand";
import { stealthClaimMessage } from "../../../packages/shared/src/messages";
import { randomBytes } from "node:crypto";
import { base58 } from "@scure/base";
import { secp256k1 } from "@noble/curves/secp256k1";
import { params } from "../../../packages/shared/src/params";
import { denomById } from "../../../packages/shared/src/tokens";
import { PAYLINK, payLinkMessage, type PayLinkAction, type PayLinkPublic } from "../../../packages/shared/src/cash_v2";
import { parseMeta, generateStealth } from "../../../packages/notes/src/stealth";
import { db, tx, type Q } from "./db";
import { append } from "./ledger";
import { queuePayout } from "./payouts";
import { ApiError, bad, isAddr, lc, exclusive, now } from "./util";

export async function announcements(fromId: number, limit: number) {
  const { rows } = await db.query(
    "SELECT id, stealth_address, ephemeral_pub_key, view_tag, denom_id, created_at FROM announcements WHERE id > $1 ORDER BY id LIMIT $2",
    [fromId, Math.min(Math.max(limit, 1), 1000)]);
  return rows;
}

export async function credits(stealthAddress: string) {
  if (!isAddr(stealthAddress)) throw bad("BAD_INPUT", "Address is malformed.");
  const { rows } = await db.query(
    `SELECT c.id, c.asset, c.amount::text, c.claimed, c.claim_to, p.status AS payout_status, p.tx_hash FROM stealth_credits c
     LEFT JOIN payouts p ON p.id=c.payout_id WHERE c.stealth_address=$1 ORDER BY c.id`, [lc(stealthAddress)]);
  return rows;
}

/** The stealth key signs where its credit should go; the payout is then queued from the company wallet. */
export async function claim(b: { stealthAddress: string; creditId: number; to: string; signature: string }) {
  if (!isAddr(b.stealthAddress) || !isAddr(b.to) || !Number.isInteger(b.creditId)) throw bad("BAD_INPUT", "Malformed claim.");
  const ok = await verifyMessage({ address: b.stealthAddress as Hex, message: stealthClaimMessage(b.stealthAddress, b.creditId, b.to, brand.name), signature: b.signature as Hex }).catch(() => false);
  if (!ok) throw new ApiError(401, "BAD_SIGNATURE", "Signature was not made by the stealth key.");
  return exclusive(() => tx(async (c) => {
    const r = (await c.query("SELECT * FROM stealth_credits WHERE id=$1 AND stealth_address=$2 FOR UPDATE", [b.creditId, lc(b.stealthAddress)])).rows[0];
    if (!r) throw bad("NO_CREDIT", "No credit for that stealth address.");
    if (r.claimed) throw bad("ALREADY_CLAIMED", "Already moved.");
    const payoutId = await queuePayout(c, "stealth.claim", r.asset, BigInt(r.amount), b.to, `stealth:${r.id}`);
    await c.query("UPDATE stealth_credits SET claimed=true, claim_to=$2, payout_id=$3 WHERE id=$1", [r.id, lc(b.to), payoutId]);
    await append(c, "stealth.claim", { creditId: r.id, to: lc(b.to), payoutId });
    return { payoutId };
  }));
}

// ---------- payment links ----------
// A link holds a receiver's public stealth meta-address plus an optional label and requested denomination. No secrets.
// Listing and revoking are authorised by a signature from the receiver's link-management key (derived from their local stealth keys).

const LINK_ID = /^[1-9A-HJ-NP-Za-km-z]{8,16}$/;
const CTRL = /[\u0000-\u001f\u007f\u2028\u2029]/;

async function checkLinkSig(a: PayLinkAction, issuedAt: unknown, signature: unknown) {
  if (!isAddr(a.owner)) throw bad("BAD_INPUT", "Owner key is malformed.");
  const t = Number(issuedAt);
  if (!Number.isInteger(t) || Math.abs(now() - t) > params.signatureTtlSeconds) throw new ApiError(401, "STALE_SIGNATURE", "Signature expired. Sign again.");
  const ok = typeof signature === "string" && await verifyMessage({ address: a.owner as Hex, message: payLinkMessage(a, t, brand.name), signature: signature as Hex }).catch(() => false);
  if (!ok) throw new ApiError(401, "BAD_SIGNATURE", "Signature was not made by the link key.");
}

function linkStatus(r: { status: string; expires_at: Date | null }): PayLinkPublic["status"] {
  if (r.status === "active" && r.expires_at && r.expires_at.getTime() <= Date.now()) return "expired";
  return r.status as PayLinkPublic["status"];
}

export async function createLink(b: { owner: string; meta: string; label?: string; denomId?: number | null; expiresInHours?: number | null; oneTime?: boolean; nonce: string; issuedAt: number; signature: string }) {
  const meta = String(b.meta ?? "").trim();
  try { parseMeta(meta); } catch (e) { throw bad("BAD_META", (e as Error).message); }
  const label = String(b.label ?? "").trim();
  if (label.length > PAYLINK.labelMax || CTRL.test(label)) throw bad("BAD_LABEL", `Label must be at most ${PAYLINK.labelMax} characters on one line.`);
  const denom = b.denomId == null || (b.denomId as unknown) === "" ? 0 : Number(b.denomId);
  if (denom !== 0 && !denomById(denom)) throw bad("NO_DENOMINATION", "Requested amount must be one of the pool sizes.");
  const hours = b.expiresInHours == null ? 0 : Number(b.expiresInHours);
  if (!Number.isInteger(hours) || hours < 0 || hours > PAYLINK.maxExpiryHours) throw bad("BAD_EXPIRY", "Expiry must be between 1 hour and 1 year, or none.");
  const oneTime = b.oneTime === true;
  if (oneTime && !denom) throw bad("ONE_TIME_NEEDS_AMOUNT", "A one-time link needs a requested amount.");
  if (typeof b.nonce !== "string" || !/^[0-9a-f]{16,64}$/.test(b.nonce)) throw bad("BAD_INPUT", "Nonce is malformed.");
  const owner = lc(String(b.owner ?? ""));
  await checkLinkSig({ action: "create", owner, meta, label, denom, expiresInHours: hours, oneTime, nonce: b.nonce }, b.issuedAt, b.signature);
  return exclusive(async () => {
    const n = await db.query("SELECT count(*)::int AS n FROM pay_links WHERE owner=$1 AND status='active'", [owner]);
    if (n.rows[0].n >= PAYLINK.maxActivePerOwner) throw bad("TOO_MANY_LINKS", "Revoke an old link first.");
    const id = base58.encode(randomBytes(8));
    const r = await db.query(
      `INSERT INTO pay_links (id, owner, meta, label, denom_id, one_time, expires_at, nonce)
       VALUES ($1,$2,$3,$4,$5,$6, CASE WHEN $7::int > 0 THEN now() + make_interval(hours => $7::int) ELSE NULL END, $8)
       ON CONFLICT (owner, nonce) DO NOTHING RETURNING id, expires_at`,
      [id, owner, meta, label || null, denom || null, oneTime, hours, b.nonce]);
    if (!r.rowCount) throw bad("DUPLICATE", "That request was already used.");
    return { id, expiresAt: r.rows[0].expires_at };
  });
}

export async function getLink(id: string): Promise<PayLinkPublic> {
  if (!LINK_ID.test(id)) throw new ApiError(404, "NOT_FOUND", "No such payment link.");
  const r = (await db.query("SELECT * FROM pay_links WHERE id=$1", [id])).rows[0];
  if (!r) throw new ApiError(404, "NOT_FOUND", "No such payment link.");
  const status = linkStatus(r);
  return { id: r.id, status, meta: status === "active" ? r.meta : null, label: r.label, denomId: r.denom_id, oneTime: r.one_time,
    expiresAt: r.expires_at?.toISOString() ?? null, createdAt: r.created_at.toISOString() };
}

export async function listLinks(b: { owner: string; issuedAt: number; signature: string }) {
  const owner = lc(String(b.owner ?? ""));
  await checkLinkSig({ action: "list", owner }, b.issuedAt, b.signature);
  const { rows } = await db.query("SELECT * FROM pay_links WHERE owner=$1 ORDER BY created_at DESC LIMIT 200", [owner]);
  return rows.map((r) => ({ id: r.id, status: linkStatus(r), label: r.label, denomId: r.denom_id, oneTime: r.one_time,
    expiresAt: r.expires_at?.toISOString() ?? null, createdAt: r.created_at.toISOString(), payCount: r.pay_count, lastPaidAt: r.last_paid_at?.toISOString() ?? null }));
}

export async function revokeLink(b: { owner: string; id: string; issuedAt: number; signature: string }) {
  const owner = lc(String(b.owner ?? "")), id = String(b.id ?? "");
  if (!LINK_ID.test(id)) throw new ApiError(404, "NOT_FOUND", "No such payment link.");
  await checkLinkSig({ action: "revoke", owner, id }, b.issuedAt, b.signature);
  return exclusive(async () => {
    const r = await db.query("UPDATE pay_links SET status='revoked', revoked_at=now() WHERE id=$1 AND owner=$2 AND status='active' RETURNING id", [id, owner]);
    if (!r.rowCount) {
      const e = await db.query("SELECT status FROM pay_links WHERE id=$1 AND owner=$2", [id, owner]);
      if (!e.rowCount) throw new ApiError(404, "NOT_FOUND", "No such payment link.");
    }
    return { ok: true };
  });
}

/**
 * Called inside the withdrawal transaction. The payer reveals the ephemeral private key of this one payment so the server can
 * check that the one-time address really derives from the link's meta-address. Only the count and time are stored on the link,
 * not the note, nullifier or address.
 */
export async function consumeLinkPayment(c: Q, b: { id: string; ephemeralPrivateKey: string }, denomId: number, recipient: string, stealth: { ephemeralPubKey: string; viewTag: number }) {
  if (typeof b?.id !== "string" || !LINK_ID.test(b.id)) throw bad("NO_LINK", "Unknown payment link.");
  if (typeof b.ephemeralPrivateKey !== "string" || !/^0x[0-9a-fA-F]{64}$/.test(b.ephemeralPrivateKey)) throw bad("BAD_LINK_PAYMENT", "Ephemeral key is malformed.");
  const r = (await c.query("SELECT * FROM pay_links WHERE id=$1 FOR UPDATE", [b.id])).rows[0];
  if (!r) throw bad("NO_LINK", "Unknown payment link.");
  const st = linkStatus(r);
  if (st !== "active") throw bad("LINK_" + st.toUpperCase(), st === "paid" ? "This link was already paid." : `This link is ${st}.`);
  if (r.denom_id && r.denom_id !== denomId) throw bad("LINK_AMOUNT", "This link asks for a different amount.");
  const eph = Uint8Array.from(Buffer.from(b.ephemeralPrivateKey.slice(2), "hex"));
  if (!secp256k1.utils.isValidPrivateKey(eph)) throw bad("BAD_LINK_PAYMENT", "Ephemeral key is out of range.");
  const g = generateStealth(r.meta, eph);
  if (lc(g.stealthAddress) !== lc(recipient) || lc(g.ephemeralPubKey) !== lc(stealth.ephemeralPubKey) || g.viewTag !== stealth.viewTag)
    throw bad("LINK_MISMATCH", "The one-time address does not belong to this link's receiver.");
  await c.query(`UPDATE pay_links SET pay_count=pay_count+1, last_paid_at=now(), status=CASE WHEN one_time THEN 'paid' ELSE status END WHERE id=$1`, [b.id]);
}
