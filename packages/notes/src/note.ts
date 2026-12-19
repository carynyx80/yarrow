// Shielded notes: generation and base58check string encoding.
import { sha256 } from "@noble/hashes/sha2";
import { base58 } from "@scure/base";
import { H1, H2, bytesToBig, bigToBytes, toHex32 } from "./field";

export type Note = { chainId: number; pool: string; denomId: number; nullifier: bigint; secret: bigint; leafIndex: number };
export const PENDING_INDEX = 0xffffffff;

export function newNote(chainId: number, pool: string, denomId: number): Note {
  const r = crypto.getRandomValues(new Uint8Array(62));
  return { chainId, pool, denomId, nullifier: bytesToBig(r.slice(0, 31)), secret: bytesToBig(r.slice(31)), leafIndex: PENDING_INDEX };
}
export const commitmentOf = (n: Pick<Note, "nullifier" | "secret">) => H1(H2(n.nullifier, n.secret));
export const nullifierHashOf = (n: Pick<Note, "nullifier">) => H1(n.nullifier);
export const commitmentHex = (n: Note) => toHex32(commitmentOf(n));
export const nullifierHashHex = (n: Note) => toHex32(nullifierHashOf(n));

const checksum = (b: Uint8Array) => sha256(sha256(b)).slice(0, 4);
export function encodeNote(n: Note, prefix: string): string {
  const p = new Uint8Array(1 + 4 + 20 + 2 + 31 + 31 + 4);
  const dv = new DataView(p.buffer);
  p[0] = 1;
  dv.setUint32(1, n.chainId);
  const pool = n.pool.replace(/^0x/, "");
  for (let i = 0; i < 20; i++) p[5 + i] = parseInt(pool.slice(i * 2, i * 2 + 2), 16);
  dv.setUint16(25, n.denomId);
  p.set(bigToBytes(n.nullifier, 31), 27);
  p.set(bigToBytes(n.secret, 31), 58);
  dv.setUint32(89, n.leafIndex >>> 0);
  const full = new Uint8Array(p.length + 4);
  full.set(p); full.set(checksum(p), p.length);
  return `${prefix}note-v1-${base58.encode(full)}`;
}
export function decodeNote(s: string, prefixes: string[]): Note {
  const m = /^([a-z0-9]+)note-v1-([1-9A-HJ-NP-Za-km-z]+)$/.exec(s.trim());
  if (!m || !prefixes.includes(m[1])) throw new Error("Not a recognised note string.");
  const full = base58.decode(m[2]);
  if (full.length !== 97) throw new Error("Note has the wrong length.");
  const p = full.slice(0, 93), c = full.slice(93);
  const ok = checksum(p);
  if (ok.some((x, i) => x !== c[i])) throw new Error("Note checksum does not match. Check for a typo.");
  if (p[0] !== 1) throw new Error("Unsupported note version.");
  const dv = new DataView(p.buffer, p.byteOffset);
  const pool = "0x" + Array.from(p.slice(5, 25), (x) => x.toString(16).padStart(2, "0")).join("");
  return { chainId: dv.getUint32(1), pool, denomId: dv.getUint16(25), nullifier: bytesToBig(p.slice(27, 58)), secret: bytesToBig(p.slice(58, 89)), leafIndex: dv.getUint32(89) };
}
