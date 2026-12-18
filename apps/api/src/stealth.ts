import { verifyMessage, type Hex } from "viem";
import { brand } from "../../../packages/shared/src/brand";
import { stealthClaimMessage } from "../../../packages/shared/src/messages";
import { db, tx } from "./db";
import { append } from "./ledger";
import { queuePayout } from "./payouts";
import { ApiError, bad, isAddr, lc, exclusive } from "./util";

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
