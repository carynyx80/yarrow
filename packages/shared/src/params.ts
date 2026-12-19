// [DEFAULT] design parameters. Off-chain mode: these are enforced by the Yarrow ledger server.
export const COMPANY_WALLET = "0x54d6a3c2ced47946cd7659c9adc28e6239370d16" as const;

export const params = {
  stage: 2,
  mode: "offchain" as const,
  pool: {
    levels: 20,
    rootHistory: 100,
    feeBps: 25, // 0.25% of the denomination
    maxFeeBps: 100,
    maxLeaves: 50_000,
  },
  safe: {
    defaultDelay: 24 * 3600,
    minDelay: 3600,
    maxDelay: 7 * 24 * 3600,
    executionWindow: 72 * 3600,
    delayDecreaseWait: 48 * 3600,
    maxPending: 8,
    recoveryLeaves: 1024,
    setupFeeUsdg: 1_000_000n, // 1 USDG (6 decimals)
    maxAssets: 24,
  },
  notes: { autoLockMinutes: 15 },
  signatureTtlSeconds: 600,
  confirmations: 1,
} as const;
