// Passphrase encryption for notes, backups and recovery bundles (AES-256-GCM, PBKDF2-SHA-256 600k).
export type Sealed = { v: 1; kdf: { name: "PBKDF2-SHA-256"; salt: string; iterations: number }; cipher: "AES-256-GCM"; iv: string; ciphertext: string };
const b64 = (b: Uint8Array) => btoa(String.fromCharCode(...b));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
export const KDF_ITERATIONS = 600_000;

async function deriveKey(pass: string, salt: Uint8Array, iterations: number) {
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(pass), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt: salt as BufferSource, iterations }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}
export async function seal(plaintext: string, pass: string): Promise<Sealed> {
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(pass, salt, KDF_ITERATIONS);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(plaintext)));
  return { v: 1, kdf: { name: "PBKDF2-SHA-256", salt: b64(salt), iterations: KDF_ITERATIONS }, cipher: "AES-256-GCM", iv: b64(iv), ciphertext: b64(ct) };
}
export async function open(s: Sealed, pass: string): Promise<string> {
  if (s.v !== 1 || s.cipher !== "AES-256-GCM" || s.kdf?.name !== "PBKDF2-SHA-256" || s.kdf.iterations < 100_000) throw new Error("Unsupported file format.");
  const key = await deriveKey(pass, unb64(s.kdf.salt), s.kdf.iterations);
  try {
    return new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(s.iv) }, key, unb64(s.ciphertext)));
  } catch {
    throw new Error("Wrong passphrase, or the file was changed.");
  }
}
