import { keccak_256 } from "@noble/hashes/sha3";
import { poseidon1, poseidon2 } from "poseidon-lite";
export const P = 21888242871839275222246405745257275088548364400416034343698204186575808495617n;
export const toHex32 = (x: bigint) => "0x" + x.toString(16).padStart(64, "0");
export const bytesToBig = (b: Uint8Array) => b.reduce((a, x) => (a << 8n) | BigInt(x), 0n);
export const bigToBytes = (x: bigint, len: number) => { const o = new Uint8Array(len); let v = x; for (let i = len - 1; i >= 0; i--) { o[i] = Number(v & 0xffn); v >>= 8n; } return o; };
export const H1 = (a: bigint) => poseidon1([a]);
export const H2 = (a: bigint, b: bigint) => poseidon2([a, b]);
export const ZERO_LEAF = bytesToBig(keccak_256(new TextEncoder().encode("cairn-empty"))) % P;
