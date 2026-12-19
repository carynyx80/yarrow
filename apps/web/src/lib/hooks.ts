import { useApi } from "./api";
import { assets } from "@pkg/shared/src/tokens";
export type Config = { companyWallet: string; autoPayout: boolean; setupFee: string; stage: number; params: any };
export const useConfig = () => useApi<Config>("/v1/config");
export type PriceRow = { symbol: string; usd: number | null; updatedAt: number | null; stale: boolean; uiMultiplier?: string };
export function usePrices() {
  const p = useApi<{ prices: PriceRow[] }>("/v1/prices", 60_000);
  const bySymbol = new Map((p.data?.prices ?? []).map((x) => [x.symbol, x]));
  return { ...p, bySymbol };
}
/** Display amount and USD value for a raw balance (stock tokens use uiMultiplier for quantity; feeds already price one token). */
export function valueOf(assetAddr: string, raw: string, prices: Map<string, PriceRow>) {
  const a = assets.find((x) => x.address.toLowerCase() === assetAddr.toLowerCase());
  if (!a) return { symbol: "?", qty: 0, usd: null as number | null, price: undefined as PriceRow | undefined };
  const pr = prices.get(a.symbol);
  const mult = a.kind === "stock" && pr?.uiMultiplier ? Number(BigInt(pr.uiMultiplier)) / 1e18 : 1;
  const qty = (Number(BigInt(raw)) / 10 ** a.decimals) * mult;
  const usd = pr?.usd != null ? (Number(BigInt(raw)) / 10 ** a.decimals) * pr.usd : null;
  return { symbol: a.symbol, qty, usd, price: pr };
}
