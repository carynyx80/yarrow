import { describe, it, expect } from "vitest";
import * as snarkjs from "snarkjs";
import { readFileSync } from "node:fs";
import { newNote, commitmentOf } from "../packages/notes/src/note";
import { MerkleTree } from "../packages/notes/src/tree";
import { withdrawInput } from "../packages/notes/src/witness";

const vkey = JSON.parse(readFileSync("circuits/verification_key.json", "utf8"));
describe("withdraw circuit (real Groth16)", { timeout: 120000 }, () => {
  it("proves, verifies, and rejects tampered public inputs", async () => {
    const t = new MerkleTree();
    const notes = Array.from({ length: 5 }, () => newNote(4663, "0x54d6a3c2ced47946cd7659c9adc28e6239370d16", 3));
    notes.forEach((n) => (n.leafIndex = t.insert(commitmentOf(n))));
    const inp = withdrawInput(notes[2], t.path(2), "0x00000000000000000000000000000000000000aa", "0x54d6a3c2ced47946cd7659c9adc28e6239370d16", 250000n);
    const t0 = performance.now();
    const { proof, publicSignals } = await snarkjs.groth16.fullProve(inp, "public/zk/withdraw.wasm", "public/zk/withdraw_final.zkey");
    console.log("node proving ms", Math.round(performance.now() - t0));
    expect(await snarkjs.groth16.verify(vkey, publicSignals, proof)).toBe(true);
    for (const i of [2, 3, 4, 6]) {
      const bad = [...publicSignals]; bad[i] = (BigInt(bad[i]) + 1n).toString();
      expect(await snarkjs.groth16.verify(vkey, bad, proof)).toBe(false);
    }
    await expect(snarkjs.groth16.fullProve({ ...inp, secret: "5" }, "public/zk/withdraw.wasm", "public/zk/withdraw_final.zkey")).rejects.toThrow();
  });
});
