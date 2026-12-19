// Agent marketplace: shared rules, limits and signed-message builders. Client and server build messages identically.
export const MARKET = {
  feeBps: 1000, // 10% to Yarrow, 90% to the expert, split on-chain by YarrowRevenueSplitter
  priceMax: 10_000_000_000n, // 10,000 USDG (6 decimals)
  periodSeconds: 30 * 24 * 3600, // a monthly order covers 30 days
  sessionSeconds: 24 * 3600,
  nameMax: 48,
  taglineMax: 120,
  descriptionMax: 2000,
  instructionsMax: 8000,
  messageMax: 4000,
  chatHistoryMax: 40, // messages sent to the model per reply
  chatDailyMax: 100, // replies per order per day
  rulesMax: 8,
  allowlistMax: 32,
} as const;

export type AgentKind = "automation" | "assistant";
export type Billing = "once" | "monthly";

/** One rule of an automation agent. Every condition set must hold for the rule to fire. */
export type Rule = {
  action: "alert" | "cancel";
  minAmount?: string; // base units; the request amount is at least this
  assets?: string[]; // lowercase token addresses; the request asset is one of these
  notTo?: string[]; // lowercase addresses; the destination is NOT one of these (an allowlist)
  hoursUtc?: [number, number]; // the request is made in [start, end) UTC hours; start > end wraps midnight
};

export type RequestFacts = { asset: string; amount: bigint; to: string; at: number };

const isAddr = (a: unknown): a is string => typeof a === "string" && /^0x[0-9a-f]{40}$/.test(a);

/** Validate and normalise an automation rule set. Throws an Error with a plain reason. */
export function parseRules(input: unknown): Rule[] {
  if (!Array.isArray(input) || input.length === 0) throw new Error("Add at least one rule.");
  if (input.length > MARKET.rulesMax) throw new Error(`At most ${MARKET.rulesMax} rules.`);
  return input.map((r0, i) => {
    const r = (r0 ?? {}) as Record<string, unknown>;
    const n = `Rule ${i + 1}`;
    if (r.action !== "alert" && r.action !== "cancel") throw new Error(`${n}: action must be alert or cancel.`);
    const out: Rule = { action: r.action };
    if (r.minAmount != null && r.minAmount !== "") {
      if (typeof r.minAmount !== "string" || !/^\d{1,60}$/.test(r.minAmount)) throw new Error(`${n}: minimum amount must be whole base units.`);
      out.minAmount = BigInt(r.minAmount).toString();
    }
    for (const k of ["assets", "notTo"] as const) {
      if (r[k] == null) continue;
      const list = r[k];
      if (!Array.isArray(list) || list.length === 0 || list.length > MARKET.allowlistMax) throw new Error(`${n}: ${k} needs 1 to ${MARKET.allowlistMax} addresses.`);
      const norm = list.map((a) => String(a).toLowerCase());
      if (!norm.every(isAddr)) throw new Error(`${n}: ${k} has a malformed address.`);
      out[k] = [...new Set(norm)];
    }
    if (r.hoursUtc != null) {
      const h = r.hoursUtc;
      if (!Array.isArray(h) || h.length !== 2 || !h.every((x) => Number.isInteger(x) && x >= 0 && x <= 23) || h[0] === h[1]) throw new Error(`${n}: hours must be two different whole hours from 0 to 23.`);
      out.hoursUtc = [h[0], h[1]];
    }
    if (out.minAmount && out.assets?.length !== 1) throw new Error(`${n}: a minimum amount needs exactly one asset, so its decimals are known.`);
    if (!out.minAmount && !out.assets && !out.notTo && !out.hoursUtc) throw new Error(`${n}: add at least one condition.`);
    return out;
  });
}

export function ruleMatches(r: Rule, f: RequestFacts): boolean {
  if (r.minAmount && f.amount < BigInt(r.minAmount)) return false;
  if (r.assets && !r.assets.includes(f.asset.toLowerCase())) return false;
  if (r.notTo && r.notTo.includes(f.to.toLowerCase())) return false;
  if (r.hoursUtc) {
    const h = new Date(f.at * 1000).getUTCHours();
    const [s, e] = r.hoursUtc;
    const inside = s < e ? h >= s && h < e : h >= s || h < e;
    if (!inside) return false;
  }
  return true;
}

/** The strongest action any rule takes on this request: cancel beats alert. */
export function evaluate(rules: Rule[], f: RequestFacts): { action: "cancel" | "alert" | null; rule: number | null } {
  let best: { action: "cancel" | "alert" | null; rule: number | null } = { action: null, rule: null };
  rules.forEach((r, i) => {
    if (!ruleMatches(r, f)) return;
    if (r.action === "cancel" && best.action !== "cancel") best = { action: "cancel", rule: i };
    else if (!best.action) best = { action: "alert", rule: i };
  });
  return best;
}

export const splitOf = (amount: bigint) => {
  const fee = (amount * BigInt(MARKET.feeBps)) / 10_000n;
  return { fee, expert: amount - fee };
};

/** EIP-191 sign-in message for a marketplace session. */
export function sessionMessage(address: string, issuedAt: number, nonce: string, brandName: string) {
  return [`${brandName} marketplace sign-in`, `chain: 4663`, `address: ${address.toLowerCase()}`, `nonce: ${nonce}`, `issued: ${issuedAt}`].join("\n");
}
