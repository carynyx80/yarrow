import { describe, it, expect } from "vitest";
import { newNote, encodeNote, decodeNote, commitmentOf } from "../packages/notes/src/note";
import { MerkleTree, zeros } from "../packages/notes/src/tree";
import { H2 } from "../packages/notes/src/field";
import { newStealthKeys, metaAddress, generateStealth, checkAnnouncement } from "../packages/notes/src/stealth";
import { secp256k1 } from "@noble/curves/secp256k1";
import { keccak_256 } from "@noble/hashes/sha3";
import { seal, open } from "../packages/notes/src/crypto";

describe("note string", () => {
  it("round trips", () => {
    const n = newNote(4663, "0xd1e694a15f9d988b1e08004b4169c5485b69c153", 3);
    n.leafIndex = 42;
    const s = encodeNote(n, "yarrow");
    expect(s.startsWith("yarrownote-v1-")).toBe(true);
    expect(decodeNote(s, ["yarrow"])).toEqual(n);
  });
  it("rejects typos", () => {
    const s = encodeNote(newNote(4663, "0xd1e694a15f9d988b1e08004b4169c5485b69c153", 1), "yarrow");
    const t = s.slice(0, -3) + (s.at(-3) === "a" ? "b" : "a") + s.slice(-2);
    expect(() => decodeNote(t, ["yarrow"])).toThrow();
  });
});

describe("merkle tree", () => {
  it("empty root is zeros[20]", () => expect(new MerkleTree().root()).toBe(zeros[20]));
  it("path recomputes root", () => {
    const t = new MerkleTree();
    for (let i = 0; i < 37; i++) t.insert(commitmentOf({ nullifier: BigInt(i + 1), secret: BigInt(i + 7) }));
    for (const idx of [0, 5, 36]) {
      const { pathElements, pathIndices, root } = t.path(idx);
      let cur = t.layers[0][idx];
      for (let h = 0; h < 20; h++) cur = pathIndices[h] ? H2(pathElements[h], cur) : H2(cur, pathElements[h]);
      expect(cur).toBe(root);
    }
  });
});

describe("stealth", () => {
  it("recipient finds and can spend", () => {
    const k = newStealthKeys();
    const meta = metaAddress(k, "yarrow");
    const g = generateStealth(meta);
    const p = checkAnnouncement(k, g.ephemeralPubKey, g.viewTag, g.stealthAddress)!;
    expect(p).not.toBeNull();
    const pub = secp256k1.getPublicKey(p, false).slice(1);
    const addr = "0x" + Buffer.from(keccak_256(pub).slice(12)).toString("hex");
    expect(addr).toBe(g.stealthAddress);
    expect(checkAnnouncement(newStealthKeys(), g.ephemeralPubKey, g.viewTag, g.stealthAddress)).toBeNull();
  });
});

describe("sealing", () => {
  it("encrypts and rejects wrong passphrase", async () => {
    const s = await seal("hello", "correct horse");
    expect(await open(s, "correct horse")).toBe("hello");
    await expect(open(s, "wrong")).rejects.toThrow();
  }, 20000);
});
