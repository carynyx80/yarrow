import { MerkleTree } from "@pkg/notes/src/tree";
import { toHex32 } from "@pkg/notes/src/field";
import { api } from "./api";
export type DenomStat = { denomId: number; symbol: "USDG" | "WETH"; asset: string; amount: string; label: string; deposits: number; withdrawals: number; anonymitySet: number; minimumFee: string; lastRoot: string; depositsPaused: boolean };

/** Download every leaf, rebuild the tree locally, and check it matches the server root (never trust a served path). */
export async function buildTree(denomId: number, expectedRoot?: string) {
  const leaves: bigint[] = [];
  for (let from = 0; ; from += 5000) {
    const r = await api<{ leaves: string[] }>(`/v1/pool/${denomId}/leaves?from=${from}&limit=5000`);
    leaves.push(...r.leaves.map(BigInt));
    if (r.leaves.length < 5000) break;
  }
  const t = new MerkleTree(leaves);
  if (expectedRoot && toHex32(t.root()) !== expectedRoot.toLowerCase()) throw new Error("Rebuilt tree does not match the server root. Try again in a moment.");
  return t;
}
