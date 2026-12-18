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
  | { action: "set_alert"; vault: string; nonce: number; webhookUrl: string };

export function ownerMessage(a: OwnerAction, issuedAt: number, brandName: string): string {
  const lines = [`${brandName} Safe action`, `chain: 4663`];
  for (const [k, v] of Object.entries(a)) lines.push(`${k}: ${String(v).toLowerCase()}`);
  lines.push(`issued: ${issuedAt}`);
  return lines.join("\n");
}

export function stealthClaimMessage(stealthAddress: string, creditId: number, to: string, brandName: string) {
  return [`${brandName} stealth claim`, `chain: 4663`, `stealth: ${stealthAddress.toLowerCase()}`, `credit: ${creditId}`, `to: ${to.toLowerCase()}`].join("\n");
}
