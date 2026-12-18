// Incremental Poseidon Merkle tree (depth 20), identical on server and client.
import { H2, ZERO_LEAF } from "./field";
export const LEVELS = 20;
export const zeros: bigint[] = (() => { const z = [ZERO_LEAF]; for (let i = 1; i <= LEVELS; i++) z.push(H2(z[i - 1], z[i - 1])); return z; })();

export class MerkleTree {
  layers: bigint[][] = Array.from({ length: LEVELS + 1 }, () => []);
  constructor(leaves: bigint[] = []) { for (const l of leaves) this.insert(l); }
  get size() { return this.layers[0].length; }
  insert(leaf: bigint): number {
    const index = this.layers[0].length;
    if (index >= 2 ** LEVELS) throw new Error("tree full");
    this.layers[0].push(leaf);
    let i = index;
    for (let h = 0; h < LEVELS; h++) {
      const p = i >> 1;
      const l = this.layers[h][p * 2] ?? zeros[h];
      const r = this.layers[h][p * 2 + 1] ?? zeros[h];
      this.layers[h + 1][p] = H2(l, r);
      i = p;
    }
    return index;
  }
  root(): bigint { return this.layers[LEVELS][0] ?? zeros[LEVELS]; }
  path(index: number): { pathElements: bigint[]; pathIndices: number[]; root: bigint } {
    if (index < 0 || index >= this.size) throw new Error("leaf index out of range");
    const pathElements: bigint[] = [], pathIndices: number[] = [];
    let i = index;
    for (let h = 0; h < LEVELS; h++) {
      pathIndices.push(i & 1);
      pathElements.push(this.layers[h][i ^ 1] ?? zeros[h]);
      i >>= 1;
    }
    return { pathElements, pathIndices, root: this.root() };
  }
}
