import * as snarkjs from "snarkjs";
import { zkArtifacts } from "@pkg/shared/src/zk-artifacts";
const toHex = (b: ArrayBuffer) => Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, "0")).join("");
async function load(a: { path: string; sha256: string }) {
  const res = await fetch(a.path);
  if (!res.ok) throw new Error(`Could not load ${a.path}.`);
  const buf = await res.arrayBuffer();
  if (toHex(await crypto.subtle.digest("SHA-256", buf)) !== a.sha256) throw new Error("Proving files failed their integrity check. Refusing to prove.");
  return new Uint8Array(buf);
}
self.onmessage = async (e: MessageEvent) => {
  try {
    (self as any).postMessage({ type: "artifacts_start" });
    const [wasm, zkey] = await Promise.all([load(zkArtifacts.wasm), load(zkArtifacts.zkey)]);
    (self as any).postMessage({ type: "witness_start" });
    const t0 = performance.now();
    const { proof, publicSignals } = await snarkjs.groth16.fullProve(e.data.input, wasm, zkey);
    (self as any).postMessage({ type: "proof_done", proof, publicSignals, ms: Math.round(performance.now() - t0) });
  } catch (err) {
    (self as any).postMessage({ type: "error", message: String((err as Error)?.message ?? err) });
  }
};
