// ERC-5564-style stealth addresses on secp256k1 (scheme 1).
import { secp256k1 } from "@noble/curves/secp256k1";
import { keccak_256 } from "@noble/hashes/sha3";
import { sha256 } from "@noble/hashes/sha2";
import { base58 } from "@scure/base";
const n = secp256k1.CURVE.n;
const G = secp256k1.ProjectivePoint.BASE;
const toHex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
const big = (b: Uint8Array) => BigInt("0x" + toHex(b));
const pad32 = (x: bigint) => { const h = x.toString(16).padStart(64, "0"); return Uint8Array.from(h.match(/../g)!.map((y) => parseInt(y, 16))); };
const addrOf = (P: InstanceType<typeof secp256k1.ProjectivePoint>) => "0x" + toHex(keccak_256(P.toRawBytes(false).slice(1)).slice(12));
const ck = (b: Uint8Array) => sha256(sha256(b)).slice(0, 4);

export type StealthKeys = { spend: Uint8Array; view: Uint8Array };
export const newStealthKeys = (): StealthKeys => ({ spend: secp256k1.utils.randomPrivateKey(), view: secp256k1.utils.randomPrivateKey() });

export function metaAddress(k: StealthKeys, slug: string) {
  const K = secp256k1.getPublicKey(k.spend, true), V = secp256k1.getPublicKey(k.view, true);
  const p = new Uint8Array(66); p.set(K); p.set(V, 33);
  const full = new Uint8Array(70); full.set(p); full.set(ck(p), 66);
  return `st:${slug}:1:${base58.encode(full)}`;
}
export function parseMeta(s: string) {
  const m = /^st:([a-z0-9]+):1:([1-9A-HJ-NP-Za-km-z]+)$/.exec(s.trim());
  if (!m) throw new Error("Not a stealth meta-address.");
  const full = base58.decode(m[2]);
  if (full.length !== 70) throw new Error("Meta-address has the wrong length.");
  const p = full.slice(0, 66);
  if (ck(p).some((x, i) => x !== full[66 + i])) throw new Error("Meta-address checksum does not match.");
  return { K: secp256k1.ProjectivePoint.fromHex(p.slice(0, 33)), V: secp256k1.ProjectivePoint.fromHex(p.slice(33)) };
}

/** Sender side: derive a one-time address for the recipient. */
export function generateStealth(meta: string, ephemeral = secp256k1.utils.randomPrivateKey()) {
  const { K, V } = parseMeta(meta);
  const r = big(ephemeral);
  const R = G.multiply(r);
  const s = keccak_256(V.multiply(r).toRawBytes(true));
  const P = K.add(G.multiply(big(s) % n));
  return { stealthAddress: addrOf(P), ephemeralPubKey: "0x" + toHex(R.toRawBytes(true)), viewTag: s[0] };
}

/** Recipient side: check an announcement; returns the stealth private key on match. */
export function checkAnnouncement(k: StealthKeys, ephemeralPubKey: string, viewTag: number, stealthAddress: string): Uint8Array | null {
  const R = secp256k1.ProjectivePoint.fromHex(ephemeralPubKey.replace(/^0x/, ""));
  const s = keccak_256(R.multiply(big(k.view)).toRawBytes(true));
  if (s[0] !== viewTag) return null;
  const K = secp256k1.ProjectivePoint.fromHex(secp256k1.getPublicKey(k.spend, true));
  const P = K.add(G.multiply(big(s) % n));
  if (addrOf(P).toLowerCase() !== stealthAddress.toLowerCase()) return null;
  return pad32((big(k.spend) + big(s)) % n);
}
