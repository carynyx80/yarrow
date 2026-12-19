// Shared constants and message formats for Private Cash features (payment links, scheduled payouts).
// Client and server build these messages identically.
import { secp256k1 } from "@noble/curves/secp256k1";
import { keccak_256 } from "@noble/hashes/sha3";

/** Server-enforced upper bound on a scheduled payout delay. */
export const MAX_SCHEDULE_DELAY_SEC = 72 * 3600;

/** Windows offered in the UI for "Split & schedule" (seconds). Each part gets its own random delay inside the window. */
export const SCHEDULE_WINDOWS: { id: string; label: string; min: number; max: number }[] = [
  { id: "1-6", label: "1–6 h", min: 3600, max: 6 * 3600 },
  { id: "1-24", label: "1–24 h", min: 3600, max: 24 * 3600 },
  { id: "6-48", label: "6–48 h", min: 6 * 3600, max: 48 * 3600 },
  { id: "24-72", label: "24–72 h", min: 24 * 3600, max: 72 * 3600 },
];

export const PAYLINK = {
  labelMax: 80,
  maxExpiryHours: 24 * 365,
  maxActivePerOwner: 100,
  /** Domain tag for the key that authorises listing and revoking links. Derived from the local stealth keys. */
  manageDomain: "yarrow/paylink-manage/v1",
};

export type PayLinkAction =
  | { action: "create"; owner: string; meta: string; label: string; denom: number; expiresInHours: number; oneTime: boolean; nonce: string }
  | { action: "list"; owner: string }
  | { action: "revoke"; owner: string; id: string };

export function payLinkMessage(a: PayLinkAction, issuedAt: number, brandName: string): string {
  const lines = [`${brandName} payment links`, `chain: 4663`];
  for (const [k, v] of Object.entries(a)) lines.push(`${k}: ${k === "meta" || k === "label" ? String(v) : String(v).toLowerCase()}`);
  lines.push(`issued: ${issuedAt}`);
  return lines.join("\n");
}

/** Deterministic management key for a receiver's payment links: restoring the notes backup restores it. */
export function payLinkManageKey(spend: Uint8Array, view: Uint8Array): `0x${string}` {
  const tag = new TextEncoder().encode(PAYLINK.manageDomain);
  const buf = new Uint8Array(tag.length + spend.length + view.length);
  buf.set(tag); buf.set(spend, tag.length); buf.set(view, tag.length + spend.length);
  let k = BigInt("0x" + Array.from(keccak_256(buf), (x) => x.toString(16).padStart(2, "0")).join("")) % secp256k1.CURVE.n;
  if (k === 0n) k = 1n;
  return `0x${k.toString(16).padStart(64, "0")}`;
}

/** Public view of a link (no secrets). */
export type PayLinkPublic = {
  id: string; status: "active" | "paid" | "revoked" | "expired"; meta: string | null; label: string | null;
  denomId: number | null; oneTime: boolean; expiresAt: string | null; createdAt: string;
};
