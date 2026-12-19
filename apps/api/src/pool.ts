import * as snarkjs from "snarkjs";
import { readFileSync } from "node:fs";
import { MerkleTree } from "../../../packages/notes/src/tree";
import { P, toHex32 } from "../../../packages/notes/src/field";
import { denominations, denomById, assetBySymbol } from "../../../packages/shared/src/tokens";
import { COMPANY_WALLET, params } from "../../../packages/shared/src/params";
import { db, tx } from "./db";
import { append } from "./ledger";
import { verifyTaggedTransfer } from "./chain";
import { bad, isAddr, isHash, lc, exclusive } from "./util";
import { queuePayout } from "./payouts";
import { consumeLinkPayment } from "./stealth";
import { MAX_SCHEDULE_DELAY_SEC } from "../../../packages/shared/src/cash_v2";
import type { Hex } from "viem";

const vkey = JSON.parse(readFileSync(new URL("../../../circuits/verification_key.json", import.meta.url), "utf8"));
const trees = new Map<number, MerkleTree>();
const roots = new Map<number, string[]>();

const pushRoot = (id: number) => {
  const r = roots.get(id)!;
  r.push(toHex32(trees.get(id)!.root()));
  if (r.length > params.pool.rootHistory) r.shift();
};

export async function loadTrees() {
  for (const d of denominations) {
    trees.set(d.id, new MerkleTree());
    roots.set(d.id, []);
    pushRoot(d.id);
  }
  const { rows } = await db.query("SELECT denom_id, leaf_index, commitment FROM deposits ORDER BY denom_id, leaf_index");
  for (const r of rows) {
    const t = trees.get(r.denom_id)!;
    if (t.size !== r.leaf_index) throw new Error(`deposit index gap in denom ${r.denom_id}`);
    t.insert(BigInt(r.commitment));
    pushRoot(r.denom_id);
  }
}

export const minimumFee = (amount: bigint) => (amount * BigInt(params.pool.feeBps) + 9999n) / 10000n;
const tree = (id: number) => { const t = trees.get(id); if (!t) throw bad("NO_DENOMINATION", "Unknown denomination."); return t; };
export const isKnownRoot = (id: number, root: string) => (roots.get(id) ?? []).includes(lc(root));

export async function denominationStats() {
  const { rows } = await db.query("SELECT denom_id, count(*)::int AS n FROM spent_nullifiers GROUP BY denom_id");
  const spent = new Map(rows.map((r) => [r.denom_id, r.n]));
  return denominations.map((d) => {
    const deposits = tree(d.id).size;
    const withdrawals = spent.get(d.id) ?? 0;
    return { denomId: d.id, symbol: d.symbol, asset: assetBySymbol(d.symbol)!.address, amount: d.amount.toString(), label: d.label,
      deposits, withdrawals, anonymitySet: deposits, outstanding: deposits - withdrawals, minimumFee: minimumFee(d.amount).toString(),
      lastRoot: toHex32(tree(d.id).root()), depositsPaused: process.env.DEPOSITS_PAUSED === "1" || deposits >= params.pool.maxLeaves };
  });
}

export function leaves(id: number, from: number, limit: number) {
  const t = tree(id);
  return t.layers[0].slice(from, from + Math.min(limit, 5000)).map(toHex32);
}
export function path(id: number, index: number) {
  const p = tree(id).path(index);
  return { root: toHex32(p.root), pathElements: p.pathElements.map(toHex32), pathIndices: p.pathIndices, leaf: toHex32(tree(id).layers[0][index]) };
}

export async function deposit(body: { denomId: number; commitment: string; txHash: string }) {
  const d = denomById(Number(body.denomId));
  if (!d) throw bad("NO_DENOMINATION", "Unknown denomination.");
  if (!isHash(body.commitment) || BigInt(body.commitment) >= P) throw bad("BAD_COMMITMENT", "Commitment must be a field element.");
  if (!isHash(body.txHash)) throw bad("BAD_TX", "Transaction hash is malformed.");
  if (process.env.DEPOSITS_PAUSED === "1") throw bad("DEPOSITS_PAUSED", "Deposits are paused. Withdrawals are not affected.");
  const commitment = lc(body.commitment), txHash = lc(body.txHash);
  const asset = assetBySymbol(d.symbol)!;
  const { from } = await verifyTaggedTransfer(txHash as Hex, asset.address, d.amount, "pool", commitment);
  return exclusive(async () => {
    const t = tree(d.id);
    if (t.size >= params.pool.maxLeaves) throw bad("CAP_REACHED", "This denomination is full.");
    const leafIndex = t.size;
    await tx(async (c) => {
      const claimed = await c.query("INSERT INTO claimed_txs (tx_hash, purpose) VALUES ($1,'pool') ON CONFLICT DO NOTHING RETURNING tx_hash", [txHash]);
      if (!claimed.rowCount) throw bad("TX_ALREADY_USED", "That transaction was already credited.");
      const dup = await c.query("SELECT 1 FROM deposits WHERE denom_id=$1 AND commitment=$2", [d.id, commitment]);
      if (dup.rowCount) throw bad("DUPLICATE_COMMITMENT", "That commitment is already in the tree.");
      await c.query("INSERT INTO deposits (denom_id, leaf_index, commitment, tx_hash) VALUES ($1,$2,$3,$4)", [d.id, leafIndex, commitment, txHash]);
      await append(c, "pool.deposit", { denomId: d.id, leafIndex, commitment, txHash, from });
    });
    t.insert(BigInt(commitment));
    pushRoot(d.id);
    return { leafIndex, root: toHex32(t.root()) };
  });
}

type Groth16Proof = { pi_a: string[]; pi_b: string[][]; pi_c: string[]; protocol?: string; curve?: string };
export async function withdraw(body: {
  denomId: number; proof: Groth16Proof; root: string; nullifierHash: string; recipient: string; fee: string; refund?: string;
  stealth?: { ephemeralPubKey: string; viewTag: number };
  /** Scheduled payout: the proof is verified and the nullifier spent now; the payout is not sent before now + delay. Direct mode only. */
  delaySeconds?: number;
  /** Pays a payment link (stealth mode only). */
  payLink?: { id: string; ephemeralPrivateKey: string };
}) {
  const d = denomById(Number(body.denomId));
  if (!d) throw bad("NO_DENOMINATION", "Unknown denomination.");
  if (!isAddr(body.recipient) || /^0x0{40}$/.test(body.recipient)) throw bad("BAD_RECIPIENT", "Recipient address is invalid.");
  if (!isHash(body.root) || !isHash(body.nullifierHash)) throw bad("BAD_INPUT", "Root and nullifier hash must be 32-byte hex.");
  if ((body.refund ?? "0") !== "0") throw bad("BAD_REFUND", "Refund must be 0.");
  let fee: bigint;
  try { fee = BigInt(body.fee); } catch { throw bad("BAD_FEE", "Fee is not a number."); }
  const min = minimumFee(d.amount);
  if (fee < min) throw bad("FEE_TOO_LOW", "Fee is below the minimum.", { minimumFee: min.toString() });
  if (fee > d.amount / 10n) throw bad("FEE_TOO_HIGH", "Fee may not exceed 10% of the note.");
  if (body.stealth) {
    if (typeof body.stealth.ephemeralPubKey !== "string" || !/^0x0[23][0-9a-fA-F]{64}$/.test(body.stealth.ephemeralPubKey)) throw bad("BAD_ANNOUNCEMENT", "Ephemeral key is malformed.");
    if (!Number.isInteger(body.stealth.viewTag) || body.stealth.viewTag < 0 || body.stealth.viewTag > 255) throw bad("BAD_ANNOUNCEMENT", "View tag is malformed.");
  }
  const delay = body.delaySeconds == null ? 0 : Number(body.delaySeconds);
  if (!Number.isInteger(delay) || delay < 0) throw bad("BAD_DELAY", "Delay must be a whole number of seconds.");
  if (delay > MAX_SCHEDULE_DELAY_SEC) throw bad("DELAY_TOO_LONG", `Delay may not exceed ${MAX_SCHEDULE_DELAY_SEC / 3600} hours.`, { maxDelaySeconds: MAX_SCHEDULE_DELAY_SEC });
  if (delay > 0 && body.stealth) throw bad("SCHEDULE_DIRECT_ONLY", "Scheduling applies to payouts to a plain address.");
  if (body.payLink && !body.stealth) throw bad("BAD_LINK_PAYMENT", "Payment links are paid to a one-time stealth address.");
  const nullifierHash = lc(body.nullifierHash), root = lc(body.root), recipient = lc(body.recipient);
  // Public signals are built here from the request and server state, never taken from the caller.
  const publicSignals = [BigInt(root), BigInt(nullifierHash), BigInt(recipient), BigInt(COMPANY_WALLET), fee, 0n, BigInt(d.id)].map(String);
  return exclusive(async () => {
    const spent = await db.query("SELECT 1 FROM spent_nullifiers WHERE nullifier_hash=$1", [nullifierHash]);
    if (spent.rowCount) throw bad("AlreadySpent", "This note was already spent.");
    if (!isKnownRoot(d.id, root)) throw bad("UnknownRoot", "The Merkle root is unknown or too old. Refresh and prove again.");
    let ok = false;
    try { ok = await snarkjs.groth16.verify(vkey, publicSignals, body.proof as snarkjs.Groth16Proof); } catch { ok = false; }
    if (!ok) throw bad("InvalidProof", "The proof did not verify.");
    const asset = assetBySymbol(d.symbol)!.address;
    const net = d.amount - fee;
    return tx(async (c) => {
      await c.query("INSERT INTO spent_nullifiers (nullifier_hash, denom_id, recipient, mode, fee) VALUES ($1,$2,$3,$4,$5)",
        [nullifierHash, d.id, recipient, body.stealth ? "stealth" : "direct", fee.toString()]);
      let payoutId: number | null = null, creditId: number | null = null;
      if (body.payLink) await consumeLinkPayment(c, body.payLink, d.id, recipient, body.stealth!);
      if (body.stealth) {
        await c.query("INSERT INTO announcements (stealth_address, ephemeral_pub_key, view_tag, denom_id) VALUES ($1,$2,$3,$4)",
          [recipient, lc(body.stealth.ephemeralPubKey), body.stealth.viewTag, d.id]);
        const r = await c.query("INSERT INTO stealth_credits (stealth_address, asset, amount) VALUES ($1,$2,$3) RETURNING id", [recipient, lc(asset), net.toString()]);
        creditId = r.rows[0].id;
      } else {
        payoutId = await queuePayout(c, "pool.withdraw", asset, net, recipient, nullifierHash, delay);
      }
      await append(c, "pool.withdraw", { denomId: d.id, nullifierHash, recipient, fee: fee.toString(), mode: body.stealth ? "stealth" : "direct", ...(delay ? { delaySeconds: delay } : {}) });
      const notBefore = payoutId && delay ? (await c.query("SELECT not_before FROM payouts WHERE id=$1", [payoutId])).rows[0].not_before as Date : null;
      return { status: "accepted", nullifierHash, payoutId, creditId, amount: net.toString(), notBefore: notBefore?.toISOString() ?? null };
    });
  });
}

export async function jobStatus(nullifierHash: string) {
  const { rows } = await db.query(
    `SELECT s.mode, s.created_at, p.status, p.tx_hash, p.id AS payout_id, p.not_before FROM spent_nullifiers s
     LEFT JOIN payouts p ON p.ref = s.nullifier_hash WHERE s.nullifier_hash=$1`, [lc(nullifierHash)]);
  if (!rows.length) return { status: "unknown" };
  const r = rows[0];
  if (r.mode === "stealth") return { status: "credited", mode: "stealth" };
  const scheduled = r.status !== "paid" && r.not_before && new Date(r.not_before).getTime() > Date.now();
  return { status: scheduled ? "scheduled" : r.status, mode: "direct", txHash: r.tx_hash, payoutId: r.payout_id, notBefore: r.not_before ? new Date(r.not_before).toISOString() : null };
}
