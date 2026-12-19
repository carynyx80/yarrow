import { describe, it, expect } from "vitest";
import { wrapDataKey, unwrapDataKey, kekFromPrf } from "../apps/web/src/lib/passkey";

const rnd = (n: number) => crypto.getRandomValues(new Uint8Array(n));

describe("passkey wrap/unwrap", () => {
  it("round-trips the data key with the same PRF output and credential", async () => {
    const dek = rnd(32), prf = rnd(32);
    const w = await wrapDataKey(dek, prf, "cred-A");
    expect(await unwrapDataKey(w, prf, "cred-A")).toEqual(dek);
  });
  it("never contains the data key or PRF output in the clear, and uses a fresh IV each time", async () => {
    const dek = rnd(32), prf = rnd(32);
    const a = await wrapDataKey(dek, prf, "c"), b = await wrapDataKey(dek, prf, "c");
    expect(a.iv).not.toEqual(b.iv);
    expect(a.ct).not.toEqual(b.ct);
    const raw = Buffer.from(a.ct, "base64");
    expect(raw.length).toBe(32 + 16);
    expect(raw.includes(Buffer.from(dek))).toBe(false);
    expect(raw.includes(Buffer.from(prf))).toBe(false);
  });
  it("rejects a different PRF output", async () => {
    const w = await wrapDataKey(rnd(32), rnd(32), "c");
    await expect(unwrapDataKey(w, rnd(32), "c")).rejects.toThrow(/couldn't unlock/);
  });
  it("is bound to the credential id", async () => {
    const prf = rnd(32), w = await wrapDataKey(rnd(32), prf, "cred-A");
    await expect(unwrapDataKey(w, prf, "cred-B")).rejects.toThrow();
  });
  it("detects tampering with the wrapped blob", async () => {
    const prf = rnd(32), w = await wrapDataKey(rnd(32), prf, "c");
    const ct = Buffer.from(w.ct, "base64"); ct[0] ^= 1;
    await expect(unwrapDataKey({ ...w, ct: ct.toString("base64") }, prf, "c")).rejects.toThrow();
  });
  it("derives a non-extractable AES-GCM key and refuses short secrets", async () => {
    const k = await kekFromPrf(rnd(32));
    expect(k.extractable).toBe(false);
    expect(k.algorithm).toMatchObject({ name: "AES-GCM", length: 256 });
    await expect(kekFromPrf(rnd(16))).rejects.toThrow(/too short/);
  });
});
