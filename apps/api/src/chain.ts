import { createPublicClient, fallback, http, erc20Abi, parseAbiItem, decodeEventLog, type Hex } from "viem";
import { COMPANY_WALLET, RECEIVING_WALLETS, params } from "../../../packages/shared/src/params";
import { assets, NATIVE, assetByAddress } from "../../../packages/shared/src/tokens";
import { bad, lc } from "./util";

export const CHAIN_ID = 4663;
const primary = process.env.RPC_URL_PRIMARY ?? "https://rpc.mainnet.chain.robinhood.com";
const secondary = process.env.RPC_URL_SECONDARY;
export const rpcUrls = [primary, ...(secondary ? [secondary] : [])];
export const client = createPublicClient({
  transport: fallback(rpcUrls.map((u) => http(u, { retryCount: 3, retryDelay: 400, timeout: 15000 }))),
});

export const TAG = { pool: "ca1f0001", vault: "ca1f0002", setup: "ca1f0003" } as const;
export type TagKind = keyof typeof TAG;
const TRANSFER = "a9059cbb";
const transferEvent = parseAbiItem("event Transfer(address indexed from, address indexed to, uint256 value)");

/** Calldata suffix the browser appends to the transfer, binding it to a commitment or vault on-chain. */
export function suffix(kind: TagKind, payload32: string) {
  return TAG[kind] + payload32.replace(/^0x/, "").toLowerCase().padStart(64, "0");
}

/**
 * Verify a transfer of exactly `amount` of `asset` into the company wallet whose calldata carries `kind`+`payload`.
 * Returns the sender. Throws ApiError with a plain reason otherwise.
 */
export async function verifyTaggedTransfer(txHash: Hex, asset: string, amount: bigint, kind: TagKind, payload32: string): Promise<{ from: string; block: bigint }> {
  const [txn, receipt, head] = await Promise.all([
    client.getTransaction({ hash: txHash }).catch(() => null),
    client.getTransactionReceipt({ hash: txHash }).catch(() => null),
    client.getBlockNumber(),
  ]);
  if (!txn || !receipt) throw bad("TX_NOT_FOUND", "Transaction not found yet. Wait for it to confirm and try again.");
  if (receipt.status !== "success") throw bad("TX_FAILED", "That transaction reverted on chain.");
  if (head - receipt.blockNumber + 1n < BigInt(params.confirmations)) throw bad("TX_UNCONFIRMED", "Waiting for confirmation.");
  const input = txn.input.slice(2).toLowerCase();
  const sfx = suffix(kind, payload32);
  const receivers = new Set(RECEIVING_WALLETS.map(lc));
  if (asset === NATIVE) {
    if (!receivers.has(lc(txn.to ?? ""))) throw bad("TX_WRONG_TARGET", "That transaction was not sent to the company wallet.");
    if (txn.value !== amount) throw bad("TX_WRONG_AMOUNT", "That transaction sent a different amount.");
    if (input !== sfx) throw bad("TX_WRONG_TAG", "That transaction is not tagged for this action.");
    return { from: lc(txn.from), block: receipt.blockNumber };
  }
  if (lc(txn.to ?? "") !== lc(asset)) throw bad("TX_WRONG_TOKEN", "That transaction is not a transfer of the expected token.");
  if (input.length !== 8 + 64 + 64 + sfx.length || !input.startsWith(TRANSFER)) throw bad("TX_WRONG_TAG", "That transaction is not tagged for this action.");
  const to = "0x" + input.slice(8 + 24, 8 + 64);
  const value = BigInt("0x" + input.slice(8 + 64, 8 + 128));
  if (!receivers.has(lc(to))) throw bad("TX_WRONG_TARGET", "That transfer was not sent to the company wallet.");
  if (value !== amount) throw bad("TX_WRONG_AMOUNT", "That transfer moved a different amount.");
  if (input.slice(8 + 128) !== sfx) throw bad("TX_WRONG_TAG", "That transaction is not tagged for this action.");
  // Balance-delta guard: the token must have emitted Transfer(from, company, amount) exactly.
  const ok = receipt.logs.some((l) => {
    if (lc(l.address) !== lc(asset)) return false;
    try {
      const ev = decodeEventLog({ abi: [transferEvent], data: l.data, topics: l.topics });
      return lc(ev.args.from) === lc(txn.from) && lc(ev.args.to) === lc(to) && ev.args.value === amount;
    } catch { return false; }
  });
  if (!ok) throw bad("TX_NO_TRANSFER", "The token did not report a matching transfer (fee-on-transfer tokens are not accepted).");
  return { from: lc(txn.from), block: receipt.blockNumber };
}

/** Verify an operator payout transaction from the company wallet. */
export async function verifyPayoutTx(txHash: Hex, asset: string, amount: bigint, to: string) {
  const [txn, receipt] = await Promise.all([client.getTransaction({ hash: txHash }), client.getTransactionReceipt({ hash: txHash })]);
  if (receipt.status !== "success") throw bad("TX_FAILED", "Payout transaction reverted.");
  if (lc(txn.from) !== lc(COMPANY_WALLET)) throw bad("TX_WRONG_SENDER", "Payout must be sent from the company wallet.");
  if (asset === NATIVE) {
    if (lc(txn.to ?? "") !== lc(to) || txn.value !== amount) throw bad("TX_MISMATCH", "Payout transaction does not match recipient and amount.");
    return;
  }
  const ok = receipt.logs.some((l) => {
    if (lc(l.address) !== lc(asset)) return false;
    try {
      const ev = decodeEventLog({ abi: [transferEvent], data: l.data, topics: l.topics });
      return lc(ev.args.from) === lc(COMPANY_WALLET) && lc(ev.args.to) === lc(to) && ev.args.value === amount;
    } catch { return false; }
  });
  if (!ok) throw bad("TX_MISMATCH", "Payout transaction does not contain the expected transfer.");
}

// ---------- prices (display only) ----------
const feedAbi = [
  { type: "function", name: "latestRoundData", stateMutability: "view", inputs: [], outputs: [
    { name: "roundId", type: "uint80" }, { name: "answer", type: "int256" }, { name: "startedAt", type: "uint256" },
    { name: "updatedAt", type: "uint256" }, { name: "answeredInRound", type: "uint80" } ] },
] as const;
const multAbi = [{ type: "function", name: "uiMultiplier", stateMutability: "view", inputs: [], outputs: [{ type: "uint256" }] }] as const;

export type Price = { symbol: string; feed: string | null; usd: number | null; updatedAt: number | null; stale: boolean; uiMultiplier?: string };
let priceCache: { at: number; data: Price[] } | null = null;
export async function prices(): Promise<Price[]> {
  if (priceCache && Date.now() - priceCache.at < 60_000) return priceCache.data;
  const nowS = Math.floor(Date.now() / 1000);
  const data = await Promise.all(assets.map(async (a): Promise<Price> => {
    let uiMultiplier: string | undefined;
    if (a.kind === "stock") uiMultiplier = (await client.readContract({ address: a.address, abi: multAbi, functionName: "uiMultiplier" }).catch(() => null))?.toString();
    if (!a.feed) return { symbol: a.symbol, feed: null, usd: null, updatedAt: null, stale: false, uiMultiplier };
    try {
      const r = await client.readContract({ address: a.feed, abi: feedAbi, functionName: "latestRoundData" });
      const updatedAt = Number(r[3]);
      return { symbol: a.symbol, feed: a.feed, usd: Number(r[1]) / 1e8, updatedAt, stale: nowS - updatedAt > a.maxAgeSec, uiMultiplier };
    } catch {
      return { symbol: a.symbol, feed: a.feed, usd: null, updatedAt: null, stale: true, uiMultiplier };
    }
  }));
  priceCache = { at: Date.now(), data };
  return data;
}

let balCache: { at: number; data: Record<string, string> } | null = null;
export async function companyBalances(): Promise<Record<string, string>> {
  if (balCache && Date.now() - balCache.at < 30_000) return balCache.data;
  const out: Record<string, string> = {};
  // Reserves count every receiving wallet: the current company wallet and any earlier ones.
  await Promise.all(assets.map(async (a) => {
    const vs = await Promise.all(RECEIVING_WALLETS.map((w) => a.address === NATIVE
      ? client.getBalance({ address: w as `0x${string}` })
      : client.readContract({ address: a.address, abi: erc20Abi, functionName: "balanceOf", args: [w as `0x${string}`] })));
    out[lc(a.address)] = vs.reduce((s, v) => s + (v as bigint), 0n).toString();
  }));
  balCache = { at: Date.now(), data: out };
  return out;
}
export const invalidateBalances = () => { balCache = null; };
export { assetByAddress };
