import { encodeFunctionData, erc20Abi, type Hex } from "viem";
import { brand } from "@pkg/shared/src/brand";
import { sessionMessage } from "@pkg/shared/src/market";
import { splitterArtifact } from "@pkg/shared/src/splitter-artifact";
import { api } from "./api";
import { publicClient, waitForTx } from "./wallet";

export type Rule = { action: "alert" | "cancel"; minAmount?: string; assets?: string[]; notTo?: string[]; hoursUtc?: [number, number] };
export type Agent = {
  id: string; expert: string; kind: "automation" | "assistant"; name: string; tagline: string; description: string;
  price: string; billing: "once" | "monthly"; status: "live" | "paused" | "delisted"; paidOrders: number; installs: number;
  config?: { rules?: Rule[]; instructions?: string }; createdAt: string; delistedReason?: string;
};
export type MarketConfig = { splitter: { address: string } | null; token: string; treasury: string; feeBps: number; assistants: boolean; artifact: { abi: unknown[]; bytecode: Hex } };
export type Order = { id: string; agentId: string; agentName?: string; buyer: string; expert: string; amount: string; fee: string; status: string; txHash: string | null; periodEnd: string | null; paidAt: string | null; billing: string };

const key = (a: string) => `market.session.${a.toLowerCase()}`;
/** A wallet sign-in session for the marketplace, cached per address until it expires. */
export async function marketAuth(address: string, signMessage: (m: string) => Promise<Hex>): Promise<{ authorization: string }> {
  const raw = localStorage.getItem(key(address));
  if (raw) {
    const s = JSON.parse(raw) as { token: string; exp: number };
    if (s.exp > Date.now() + 60_000) return { authorization: `Bearer ${s.token}` };
  }
  const issuedAt = Math.floor(Date.now() / 1000);
  const nonce = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
  const signature = await signMessage(sessionMessage(address, issuedAt, nonce, brand.name));
  const r = await api<{ token: string; expiresIn: number }>("/v1/market/session", { method: "POST", json: { address, issuedAt, nonce, signature } });
  localStorage.setItem(key(address), JSON.stringify({ token: r.token, exp: Date.now() + r.expiresIn * 1000 }));
  return { authorization: `Bearer ${r.token}` };
}
export const forgetAuth = (address: string) => localStorage.removeItem(key(address));

/** Pay an order: approve USDG to the splitter if needed, call pay(), wait, then confirm with the server. */
export async function payOrder(o: { orderId: string; splitter: string; token: string; expert: string; amount: string }, from: string,
  sendTx: (to: string | null, data: Hex) => Promise<Hex>, onStep: (s: "approve" | "pay" | "confirm") => void) {
  const amount = BigInt(o.amount);
  const allowance = await publicClient.readContract({ address: o.token as Hex, abi: erc20Abi, functionName: "allowance", args: [from as Hex, o.splitter as Hex] });
  if (allowance < amount) {
    onStep("approve");
    await waitForTx(await sendTx(o.token, encodeFunctionData({ abi: erc20Abi, functionName: "approve", args: [o.splitter as Hex, amount] })));
  }
  onStep("pay");
  const h = await sendTx(o.splitter, encodeFunctionData({ abi: splitterArtifact.abi, functionName: "pay", args: [o.orderId as Hex, o.expert as Hex, amount] }));
  await waitForTx(h);
  onStep("confirm");
  return h;
}

export const priceLabel = (a: { price: string; billing: string }, fmt: (raw: string) => string) =>
  BigInt(a.price) === 0n ? "Free" : `${fmt(a.price)} USDG${a.billing === "monthly" ? " / month" : ""}`;

export function describeRule(r: Rule, fmtAmt: (raw: string, asset: string) => string, sym: (addr: string) => string) {
  const c: string[] = [];
  if (r.minAmount && r.assets) c.push(`the amount is at least ${fmtAmt(r.minAmount, r.assets[0])}`);
  else if (r.assets) c.push(`the asset is ${r.assets.map(sym).join(" or ")}`);
  if (r.notTo) c.push(`the destination is not one of ${r.notTo.length} approved address${r.notTo.length === 1 ? "" : "es"}`);
  if (r.hoursUtc) c.push(`it is requested between ${r.hoursUtc[0]}:00 and ${r.hoursUtc[1]}:00 UTC`);
  return `${r.action === "cancel" ? "Cancel" : "Alert"} when ${c.join(" and ")}.`;
}
