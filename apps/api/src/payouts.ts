// Payouts leave the company wallet. With PAYOUT_PRIVATE_KEY set (and matching the company wallet) they are sent
// automatically, one at a time. Without it they wait for the operator, who pays from the wallet and records the tx.
import { createWalletClient, http, erc20Abi, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { COMPANY_WALLET } from "../../../packages/shared/src/params";
import { NATIVE } from "../../../packages/shared/src/tokens";
import { db, tx, type Q } from "./db";
import { append } from "./ledger";
import { client, rpcUrls, verifyPayoutTx, invalidateBalances } from "./chain";
import { bad, lc, exclusive } from "./util";

const key = process.env.PAYOUT_PRIVATE_KEY as Hex | undefined;
const account = key ? privateKeyToAccount(key) : null;
export const autoPayout = !!account && lc(account.address) === lc(COMPANY_WALLET);
if (account && !autoPayout) console.error("PAYOUT_PRIVATE_KEY does not match the company wallet; automatic payouts disabled.");
const wallet = autoPayout ? createWalletClient({ account: account!, transport: http(rpcUrls[0]) }) : null;

/** Queue a payout. With `delaySeconds` > 0 it is not sent (automatically or by the operator) before now + delay. */
export async function queuePayout(c: Q, kind: string, asset: string, amount: bigint, to: string, ref: string, delaySeconds = 0) {
  const r = await c.query(
    `INSERT INTO payouts (kind, asset, amount, to_address, status, ref, not_before)
     VALUES ($1,$2,$3,$4,'awaiting_operator',$5, CASE WHEN $6::int > 0 THEN now() + make_interval(secs => $6::int) ELSE NULL END) RETURNING id`,
    [kind, lc(asset), amount.toString(), lc(to), ref, delaySeconds]);
  return r.rows[0].id as number;
}

const DUE = "(not_before IS NULL OR not_before <= now())";

export async function listPayouts(status?: string) {
  const { rows } = await db.query(
    `SELECT id, kind, asset, amount::text, to_address, status, tx_hash, ref, last_error, attempts, created_at, paid_at, not_before, ${DUE} AS due FROM payouts
     ${status ? "WHERE status=$1" : ""} ORDER BY id DESC LIMIT 500`, status ? [status] : []);
  return rows;
}

/** Unpaid payouts that may be sent now (not_before reached or unset). */
export async function listDuePayouts() {
  const { rows } = await db.query(
    `SELECT id, kind, asset, amount::text, to_address, status, ref, not_before FROM payouts
     WHERE status IN ('awaiting_operator','retry') AND ${DUE} ORDER BY id LIMIT 500`);
  return rows;
}

export async function confirmPayout(id: number, txHash: string) {
  return exclusive(async () => {
    const { rows } = await db.query("SELECT * FROM payouts WHERE id=$1", [id]);
    const p = rows[0];
    if (!p) throw bad("NOT_FOUND", "No such payout.");
    if (p.status === "paid") throw bad("ALREADY_PAID", "Payout already recorded as paid.");
    if (p.not_before && new Date(p.not_before).getTime() > Date.now())
      throw bad("NOT_DUE", "This payout is scheduled and may not be paid yet.", { notBefore: new Date(p.not_before).toISOString() });
    const used = await db.query("SELECT 1 FROM payouts WHERE tx_hash=$1", [lc(txHash)]);
    if (used.rowCount) throw bad("TX_ALREADY_USED", "That transaction is already recorded for another payout.");
    await verifyPayoutTx(txHash as Hex, p.asset, BigInt(p.amount), p.to_address);
    await tx(async (c) => {
      await c.query("UPDATE payouts SET status='paid', tx_hash=$2, paid_at=now() WHERE id=$1", [id, lc(txHash)]);
      await append(c, "payout.paid", { id, txHash: lc(txHash) });
    });
    invalidateBalances();
    return { ok: true };
  });
}

async function sendOne() {
  const { rows } = await db.query(`SELECT * FROM payouts WHERE status IN ('awaiting_operator','retry') AND attempts < 5 AND ${DUE} ORDER BY id LIMIT 1`);
  const p = rows[0];
  if (!p || !wallet) return false;
  await db.query("UPDATE payouts SET status='sending', attempts=attempts+1 WHERE id=$1", [p.id]);
  try {
    const hash = p.asset === NATIVE
      ? await wallet.sendTransaction({ to: p.to_address, value: BigInt(p.amount), chain: null })
      : await wallet.writeContract({ address: p.asset, abi: erc20Abi, functionName: "transfer", args: [p.to_address, BigInt(p.amount)], chain: null });
    await db.query("UPDATE payouts SET tx_hash=$2 WHERE id=$1", [p.id, lc(hash)]);
    const r = await client.waitForTransactionReceipt({ hash, timeout: 120_000 });
    if (r.status !== "success") throw new Error("payout reverted");
    await tx(async (c) => {
      await c.query("UPDATE payouts SET status='paid', paid_at=now() WHERE id=$1", [p.id]);
      await append(c, "payout.paid", { id: p.id, txHash: lc(hash) });
    });
    invalidateBalances();
  } catch (e) {
    await db.query("UPDATE payouts SET status='retry', last_error=$2 WHERE id=$1", [p.id, String((e as Error).message).slice(0, 300)]);
  }
  return true;
}

export function startPayoutLoop() {
  if (!autoPayout) return;
  const tick = async () => {
    try { while (await sendOne()) { /* drain sequentially: single-flight nonce use */ } } catch (e) { console.error("payout loop", e); }
    setTimeout(tick, 5000);
  };
  setTimeout(tick, 2000);
}
