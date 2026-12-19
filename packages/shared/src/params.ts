// [DEFAULT] design parameters. Off-chain mode: these are enforced by the Yarrow ledger server.
export const COMPANY_WALLET = "0xd1e694a15f9d988b1e08004b4169c5485b69c153" as const;
/** Earlier company wallets. Still counted in proof of reserves and still accepted as a deposit receiver, so funds sent from an old open tab are not lost. */
export const LEGACY_COMPANY_WALLETS = ["0x54d6a3c2ced47946cd7659c9adc28e6239370d16"] as const;
export const RECEIVING_WALLETS: readonly string[] = [COMPANY_WALLET, ...LEGACY_COMPANY_WALLETS];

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
