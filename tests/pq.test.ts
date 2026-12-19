import { describe, it, expect } from "vitest";
import { digits, buildTree, sign, verify, sweepDigest, hex, adrs, unhex } from "../packages/pq/src/wots";
import { masterToWords, wordsToMaster } from "../packages/pq/src/mnemonic";

describe("WOTS+ digits and checksum (spec vectors)", () => {
  it("all zeros", () => expect(digits(new Uint8Array(32)).slice(64)).toEqual([3, 12, 0]));
  it("all ff", () => expect(digits(new Uint8Array(32).fill(0xff)).slice(64)).toEqual([0, 0, 0]));
  it("0123456789abcdef x4", () => {
    const m = unhex("0123456789abcdef".repeat(4));
    const d = digits(m);
    expect(d.slice(0, 16)).toEqual([...Array(16).keys()]);
    expect(d.slice(64)).toEqual([1, 14, 0]);
  });
  it("ADRS packing", () => expect(hex(adrs(2, { height: 3, index: 5 }))).toBe("0x00000002" + "00000000".repeat(3) + "00000003" + "00000005" + "00".repeat(8)));
});

describe("WOTS+ Merkle sign / verify", { timeout: 60000 }, () => {
  const master = new Uint8Array(32).map((_, i) => i);
  const vault = "0x1111111111111111111111111111111111111111";
  const tree = buildTree(master, 4663, vault, 0);
  const m = sweepDigest(4663, vault, 0, 0n, "0x2222222222222222222222222222222222222222", [vault]);
  it("round trips for leaves 0, 1, 1023", () => {
    for (const l of [0, 1, 1023]) expect(verify(m, tree.root, l, sign(tree, l, m))).toBe(true);
  });
  it("rejects tampering", () => {
    const sig = sign(tree, 7, m);
    expect(verify(m, tree.root, 8, sig)).toBe(false);
    const bad = sig.slice(); bad[100] ^= 1;
    expect(verify(m, tree.root, 7, bad)).toBe(false);
    const m2 = m.slice(); m2[0] ^= 1;
    expect(verify(m2, tree.root, 7, sig)).toBe(false);
    expect(verify(m, tree.root, 7, sig.slice(0, 2499))).toBe(false);
  });
  it("different epoch gives a different root", () => {
    expect(hex(buildTree(master, 4663, vault, 1).root)).not.toBe(hex(tree.root));
  });
  it("records KAT root", () => expect(hex(tree.root)).toMatch(/^0x[0-9a-f]{64}$/));
});

describe("mnemonic", () => {
  it("round trips 32 bytes as 24 words", () => {
    const m = crypto.getRandomValues(new Uint8Array(32));
    const w = masterToWords(m);
    expect(w.split(" ")).toHaveLength(24);
    expect(hex(wordsToMaster(w))).toBe(hex(m));
  });
});
