// Shared constants and message formats for Safe features (guardian alerts, spending limits).
// Client and server both import this file; the server enforces every bound, the client only previews.

export const GUARDIAN = {
  channels: ["email", "push", "webhook"] as const,
  /** Most subscriptions of one channel on one Safe. */
  maxPerChannel: 5,
  /** Alert kinds that reach the guardian channels. */
  alertKinds: [
    "WithdrawalRequested", "WithdrawalCancelled", "DelayChangeProposed", "OwnerChangeProposed", "EmergencySweep",
    "Reminder", "WithdrawalExpired", "LimitIncreaseProposed", "FastDelayDecreaseProposed", "GuardianTest", "GuardianChannelRemoved", "AgentFlagged", "AgentInstalled",
  ] as const,
} as const;
export type GuardianChannel = (typeof GUARDIAN.channels)[number];

export const LIMITS = {
  /** Rolling window the daily limit is measured over. */
  windowSeconds: 24 * 3600,
  /** Fast delay used for within-limit requests when the owner has not set one. */
  defaultFastDelay: 30 * 60,
  minFastDelay: 10 * 60,
  maxFastDelay: 7 * 24 * 3600,
} as const;

/** The link every alert about a withdrawal request carries. */
export const cancelPath = (vault: string, requestId: number, token: string) =>
  `/safe/${vault.toLowerCase()}/cancel?req=${requestId}&token=${token}`;

/** Fast delay actually used: never longer than the Safe's normal delay. */
export const effectiveFastDelay = (fastDelay: number | null | undefined, delay: number) => Math.min(fastDelay ?? LIMITS.defaultFastDelay, delay);

/** Preview of which delay a request would get. The server decides; this mirrors its rule. */
export function previewDelay(o: { amount: bigint; limit: bigint | null; used24h: bigint; fastDelay: number | null | undefined; delay: number }) {
  const fast = o.limit !== null && o.limit > 0n && o.amount > 0n && o.used24h + o.amount <= o.limit;
  return { fast, delay: fast ? effectiveFastDelay(o.fastDelay, o.delay) : o.delay };
}
