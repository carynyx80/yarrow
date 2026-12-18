// WOTS+ (w=16, n=32) one-time signatures under a height-10 Merkle tree, keccak256 only.
// Specification: docs/pq-spec.md. Domain prefix "cairn/pq/v1" is a protocol constant.
import sha3 from "js-sha3";
const keccak_256 = (b: Uint8Array) => new Uint8Array(sha3.keccak256.arrayBuffer(b));

export const N = 32, W = 16, LEN1 = 64, LEN2 = 3, LEN = 67, H_TREE = 10, LEAVES = 1024, SIG_BYTES = 2500;
const enc = new TextEncoder();

export const concat = (...parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
};
export const H = (...parts: Uint8Array[]) => keccak_256(concat(...parts));
export const hex = (b: Uint8Array) => "0x" + Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
export const unhex = (h: string) => {
  const s = h.startsWith("0x") ? h.slice(2) : h;
  if (s.length % 2 || /[^0-9a-fA-F]/.test(s)) throw new Error("bad hex");
  const out = new Uint8Array(s.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(s.slice(i * 2, i * 2 + 2), 16);
  return out;
};
export const u32be = (n: number) => { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, n >>> 0); return b; };
export const u256be = (n: bigint) => { const b = new Uint8Array(32); let x = n; for (let i = 31; i >= 0; i--) { b[i] = Number(x & 0xffn); x >>= 8n; } return b; };
export const addr20 = (a: string) => { const b = unhex(a); if (b.length !== 20) throw new Error("bad address"); return b; };

export const ADRS_CHAIN = 0, ADRS_LEAF_PK = 1, ADRS_TREE_NODE = 2, ADRS_ROOT = 3, ADRS_SECRET = 4;
export function adrs(type: number, f: { leaf?: number; chain?: number; step?: number; height?: number; index?: number } = {}) {
  const v = (BigInt(type) << 224n) | (BigInt(f.leaf ?? 0) << 192n) | (BigInt(f.chain ?? 0) << 160n) |
    (BigInt(f.step ?? 0) << 128n) | (BigInt(f.height ?? 0) << 96n) | (BigInt(f.index ?? 0) << 64n);
  return u256be(v);
}

export function ctxBytes(chainId: number, vault: string, epoch: number) {
  return concat(u256be(BigInt(chainId)), addr20(vault), u32be(epoch));
}
export function seeds(master: Uint8Array, chainId: number, vault: string, epoch: number) {
  if (master.length !== 32) throw new Error("master secret must be 32 bytes");
  const ctx = ctxBytes(chainId, vault, epoch);
  return {
    skSeed: H(enc.encode("cairn/pq/v1/sk-seed"), master, ctx),
    pubSeed: H(enc.encode("cairn/pq/v1/pub-seed"), master, ctx),
  };
}

export function digits(m: Uint8Array): number[] {
  if (m.length !== 32) throw new Error("digest must be 32 bytes");
  const d: number[] = [];
  for (let j = 0; j < 32; j++) { d.push(m[j] >> 4, m[j] & 0x0f); }
  let c = 0;
  for (let i = 0; i < LEN1; i++) c += 15 - d[i];
  d.push((c >> 8) & 0xf, (c >> 4) & 0xf, c & 0xf);
  return d;
}

const F = (pubSeed: Uint8Array, leaf: number, c: number, s: number, x: Uint8Array) => H(pubSeed, adrs(ADRS_CHAIN, { leaf, chain: c, step: s }), x);
export function chain(pubSeed: Uint8Array, x: Uint8Array, leaf: number, c: number, from: number, count: number) {
  let v = x;
  for (let s = from; s < from + count; s++) v = F(pubSeed, leaf, c, s, v);
  return v;
}
const sk = (skSeed: Uint8Array, leaf: number, c: number) => H(skSeed, adrs(ADRS_SECRET, { leaf, chain: c }));

export function pkLeaf(skSeed: Uint8Array, pubSeed: Uint8Array, leaf: number) {
  const ends: Uint8Array[] = [];
  for (let c = 0; c < LEN; c++) ends.push(chain(pubSeed, sk(skSeed, leaf, c), leaf, c, 0, 15));
  return H(pubSeed, adrs(ADRS_LEAF_PK, { leaf }), ...ends);
}
const nodeHash = (pubSeed: Uint8Array, h: number, i: number, l: Uint8Array, r: Uint8Array) => H(pubSeed, adrs(ADRS_TREE_NODE, { height: h, index: i }), l, r);
const rootHash = (pubSeed: Uint8Array, top: Uint8Array) => H(pubSeed, adrs(ADRS_ROOT), top);

/** Full key tree: levels[0] = 1024 leaf public keys, levels[10] = [top node]. */
export type KeyTree = { skSeed: Uint8Array; pubSeed: Uint8Array; levels: Uint8Array[][]; root: Uint8Array };
export function buildTree(master: Uint8Array, chainId: number, vault: string, epoch: number, onProgress?: (done: number) => void): KeyTree {
  const { skSeed, pubSeed } = seeds(master, chainId, vault, epoch);
  const leaves: Uint8Array[] = [];
  for (let i = 0; i < LEAVES; i++) { leaves.push(pkLeaf(skSeed, pubSeed, i)); if (onProgress && i % 32 === 31) onProgress(i + 1); }
  const levels = [leaves];
  for (let h = 1; h <= H_TREE; h++) {
    const prev = levels[h - 1], next: Uint8Array[] = [];
    for (let i = 0; i < prev.length / 2; i++) next.push(nodeHash(pubSeed, h, i, prev[2 * i], prev[2 * i + 1]));
    levels.push(next);
  }
  return { skSeed, pubSeed, levels, root: rootHash(pubSeed, levels[H_TREE][0]) };
}

export function sign(tree: KeyTree, leaf: number, m: Uint8Array): Uint8Array {
  if (leaf < 0 || leaf >= LEAVES) throw new Error("leaf out of range");
  const d = digits(m);
  const sigma: Uint8Array[] = [];
  for (let c = 0; c < LEN; c++) sigma.push(chain(tree.pubSeed, sk(tree.skSeed, leaf, c), leaf, c, 0, d[c]));
  const auth: Uint8Array[] = [];
  for (let h = 0; h < H_TREE; h++) auth.push(tree.levels[h][(leaf >> h) ^ 1]);
  const out = concat(u32be(leaf), tree.pubSeed, ...sigma, ...auth);
  if (out.length !== SIG_BYTES) throw new Error("internal: bad signature size");
  return out;
}

/** Never throws: malformed input returns false. */
export function verify(m: Uint8Array, root: Uint8Array, leaf: number, sig: Uint8Array): boolean {
  try {
    if (!(sig instanceof Uint8Array) || sig.length !== SIG_BYTES || m.length !== 32 || root.length !== 32) return false;
    if (!Number.isInteger(leaf) || leaf < 0 || leaf >= LEAVES) return false;
    if (new DataView(sig.buffer, sig.byteOffset, 4).getUint32(0) !== leaf) return false;
    const pubSeed = sig.slice(4, 36);
    const d = digits(m);
    const ends: Uint8Array[] = [];
    for (let c = 0; c < LEN; c++) {
      const s = sig.slice(36 + c * 32, 68 + c * 32);
      ends.push(chain(pubSeed, s, leaf, c, d[c], 15 - d[c]));
    }
    let x = H(pubSeed, adrs(ADRS_LEAF_PK, { leaf }), ...ends);
    let idx = leaf;
    for (let h = 0; h < H_TREE; h++) {
      const a = sig.slice(2180 + h * 32, 2212 + h * 32);
      const parent = idx >> 1;
      x = (idx & 1) === 0 ? nodeHash(pubSeed, h + 1, parent, x, a) : nodeHash(pubSeed, h + 1, parent, a, x);
      idx = parent;
    }
    const r = rootHash(pubSeed, x);
    let diff = 0;
    for (let i = 0; i < 32; i++) diff |= r[i] ^ root[i];
    return diff === 0;
  } catch {
    return false;
  }
}

// ---- action digests (bound to chain, vault, epoch and per-vault action nonce) ----
export function sweepDigest(chainId: number, vault: string, epoch: number, nonce: bigint, newRecipient: string, assetList: string[]) {
  const list = H(...assetList.map(addr20));
  return H(enc.encode("cairn/pq/v1/sweep"), u256be(BigInt(chainId)), addr20(vault), u32be(epoch), u256be(nonce), addr20(newRecipient), list);
}
export function rotateDigest(chainId: number, vault: string, epoch: number, nonce: bigint, newRoot: Uint8Array) {
  return H(enc.encode("cairn/pq/v1/rotate"), u256be(BigInt(chainId)), addr20(vault), u32be(epoch), u256be(nonce), newRoot);
}
export function unfreezeDigest(chainId: number, vault: string, epoch: number, nonce: bigint) {
  return H(enc.encode("cairn/pq/v1/unfreeze"), u256be(BigInt(chainId)), addr20(vault), u32be(epoch), u256be(nonce));
}
