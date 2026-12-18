import { buildTree, sign, hex } from "@pkg/pq/src/wots";
self.onmessage = (e: MessageEvent) => {
  const { master, chainId, vault, epoch, signLeaf, digest } = e.data as { master: Uint8Array; chainId: number; vault: string; epoch: number; signLeaf?: number; digest?: Uint8Array };
  try {
    const tree = buildTree(master, chainId, vault, epoch, (done) => (self as any).postMessage({ type: "progress", done }));
    const sig = signLeaf !== undefined && digest ? hex(sign(tree, signLeaf, digest)) : null;
    (self as any).postMessage({ type: "done", root: hex(tree.root), signature: sig });
  } catch (err) {
    (self as any).postMessage({ type: "error", message: String((err as Error)?.message ?? err) });
  }
};
