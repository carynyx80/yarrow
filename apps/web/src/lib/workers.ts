export type ProveResult = { proof: any; publicSignals: string[]; ms: number };
export function prove(input: unknown, onEvent: (t: string) => void): Promise<ProveResult> {
  return new Promise((res, rej) => {
    const w = new Worker(new URL("./prover.worker.ts", import.meta.url), { type: "module" });
    w.onmessage = (e) => {
      const d = e.data;
      if (d.type === "error") { w.terminate(); rej(new Error(d.message)); }
      else if (d.type === "proof_done") { w.terminate(); res(d); }
      else onEvent(d.type);
    };
    w.onerror = (e) => { w.terminate(); rej(new Error(e.message || "Prover failed to start.")); };
    w.postMessage({ input });
  });
}
/** Builds the 1,024-leaf WOTS+ tree in a worker; optionally signs one digest with one leaf. */
export function pqTree(args: { master: Uint8Array; chainId: number; vault: string; epoch: number; signLeaf?: number; digest?: Uint8Array }, onProgress?: (done: number) => void): Promise<{ root: string; signature: string | null }> {
  return new Promise((res, rej) => {
    const w = new Worker(new URL("./pq.worker.ts", import.meta.url), { type: "module" });
    w.onmessage = (e) => {
      const d = e.data;
      if (d.type === "progress") onProgress?.(d.done);
      else if (d.type === "done") { w.terminate(); res(d); }
      else if (d.type === "error") { w.terminate(); rej(new Error(d.message)); }
    };
    w.postMessage(args);
  });
}
