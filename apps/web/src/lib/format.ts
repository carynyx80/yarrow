import { assets, assetByAddress } from "@pkg/shared/src/tokens";
export function fmtUnits(raw: bigint | string, decimals: number, maxFrac = 6) {
  const v = BigInt(raw);
  const neg = v < 0n, a = neg ? -v : v;
  const base = 10n ** BigInt(decimals);
  const whole = a / base, frac = a % base;
  let f = frac.toString().padStart(decimals, "0").slice(0, maxFrac).replace(/0+$/, "");
  const w = whole.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return (neg ? "-" : "") + w + (f ? "." + f : "");
}
export function parseUnits(s: string, decimals: number): bigint {
  const t = s.trim().replace(/,/g, "");
  if (!/^\d*(\.\d*)?$/.test(t) || t === "" || t === ".") throw new Error("Enter a number.");
  const [w, f = ""] = t.split(".");
  if (f.length > decimals) throw new Error(`At most ${decimals} decimals.`);
  return BigInt(w || "0") * 10n ** BigInt(decimals) + BigInt((f + "0".repeat(decimals)).slice(0, decimals) || "0");
}
export const fmtAsset = (raw: bigint | string, asset: string) => { const a = assetByAddress(asset); return a ? `${fmtUnits(raw, a.decimals)} ${a.symbol}` : String(raw); };
export const short = (a?: string | null) => (a ? `${a.slice(0, 6)}…${a.slice(-4)}` : "");
export const group4 = (h: string) => h.replace(/^0x/, "").match(/.{1,4}/g)?.join(" ") ?? h;
export const usd = (n: number | null | undefined) => n == null ? "—" : n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 });
export function dur(sec: number) {
  if (sec <= 0) return "00:00:00";
  const d = Math.floor(sec / 86400), h = Math.floor((sec % 86400) / 3600), m = Math.floor((sec % 3600) / 60), s = Math.floor(sec % 60);
  const hh = String(h).padStart(2, "0"), mm = String(m).padStart(2, "0"), ss = String(s).padStart(2, "0");
  return d ? `${d}d ${hh}:${mm}:${ss}` : `${hh}:${mm}:${ss}`;
}
export const humanDelay = (s: number) => s % 86400 === 0 ? `${s / 86400} day${s === 86400 ? "" : "s"}` : s % 3600 === 0 ? `${s / 3600} hour${s === 3600 ? "" : "s"}` : `${Math.round(s / 60)} min`;
export const localTime = (unix: number) => new Date(unix * 1000).toLocaleString(undefined, { year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", timeZoneName: "short" });
export { assets };
