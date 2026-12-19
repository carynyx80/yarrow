// Human-readable messages the owner signs (EIP-191) for off-chain Safe actions. Client and server build them identically.
export type OwnerAction =
  | { action: "create_vault"; vault: string; owner: string; recoveryRoot: string; delay: number; userSalt: string }
  | { action: "request_withdrawal"; vault: string; nonce: number; asset: string; amount: string; to: string }
  | { action: "execute_withdrawal"; vault: string; nonce: number; requestId: number }
  | { action: "cancel_withdrawal"; vault: string; nonce: number; requestId: number }
  | { action: "increase_delay"; vault: string; nonce: number; delay: number }
  | { action: "propose_delay"; vault: string; nonce: number; delay: number }
  | { action: "apply_delay"; vault: string; nonce: number }
  | { action: "cancel_delay"; vault: string; nonce: number }
  | { action: "propose_owner"; vault: string; nonce: number; newOwner: string }
  | { action: "execute_owner"; vault: string; nonce: number }
  | { action: "set_alert"; vault: string; nonce: number; webhookUrl: string }
  // Guardian alerts (channel: email | push | webhook; target: address, push endpoint or URL).
  | { action: "guardian_subscribe"; vault: string; nonce: number; channel: string; target: string }
  | { action: "guardian_unsubscribe"; vault: string; nonce: number; subscription: number }
  | { action: "guardian_test"; vault: string; nonce: number }
  // Spending limits. Lowering a limit or raising the fast delay applies now; the opposite becomes a proposal.
  | { action: "set_limit"; vault: string; nonce: number; asset: string; limit: string }
  | { action: "apply_limit"; vault: string; nonce: number; asset: string }
  | { action: "cancel_limit"; vault: string; nonce: number; asset: string }
  | { action: "set_fast_delay"; vault: string; nonce: number; fastDelay: number }
  | { action: "apply_fast_delay"; vault: string; nonce: number }
  | { action: "cancel_fast_delay"; vault: string; nonce: number }
  // Marketplace automation agents: they can only cancel withdrawal requests or send alerts, never move funds.
  | { action: "agent_install"; vault: string; nonce: number; agent: string }
  | { action: "agent_remove"; vault: string; nonce: number; install: number };

/** Backwards compatible: one "key: value" line per field in insertion order. Undefined fields are skipped so older actions sign the same text. */
export function ownerMessage(a: OwnerAction, issuedAt: number, brandName: string): string {
  const lines = [`${brandName} Safe action`, `chain: 4663`];
  for (const [k, v] of Object.entries(a)) if (v !== undefined) lines.push(`${k}: ${String(v).toLowerCase()}`);
  lines.push(`issued: ${issuedAt}`);
  return lines.join("\n");
}

export function stealthClaimMessage(stealthAddress: string, creditId: number, to: string, brandName: string) {
  return [`${brandName} stealth claim`, `chain: 4663`, `stealth: ${stealthAddress.toLowerCase()}`, `credit: ${creditId}`, `to: ${to.toLowerCase()}`].join("\n");
}
