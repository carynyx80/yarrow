// Passkey unlock for the local notes vault (WebAuthn PRF extension).
//
// How it works: at enrolment we ask the authenticator to evaluate its PRF (a keyed HMAC held inside the
// authenticator, released only after user verification) on a random 32-byte salt. The 32-byte output is run
// through HKDF-SHA-256 into an AES-256-GCM key-encryption key, which wraps the vault's random data key.
// We store only { credential id, PRF salt, wrapped data key } next to the vault. The PRF output itself is
// never stored, and it is wiped from memory right after use.
//
// There is no server in this flow and no assertion is verified: the security comes from the fact that only
// the authenticator can recompute the PRF output, not from the WebAuthn signature. The random challenge is
// therefore not checked anywhere, which is fine for local key derivation.

export type WrappedKey = { iv: string; ct: string };
export type PasskeyRecord = { v: 1; credentialId: string; prfSalt: string; wrapped: WrappedKey; createdAt: number };

export const UNSUPPORTED_MSG = "This browser or passkey doesn't support passkey unlock. Your passphrase still works.";
export class PasskeyUnsupported extends Error { constructor() { super(UNSUPPORTED_MSG); this.name = "PasskeyUnsupported"; } }

const HKDF_INFO = new TextEncoder().encode("yarrow/notes-passkey-unlock/v1");
const b64 = (b: Uint8Array) => btoa(String.fromCharCode(...b));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const b64url = (b: Uint8Array) => b64(b).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64url = (s: string) => unb64(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4));
const bytes = (x: BufferSource) => new Uint8Array(x instanceof ArrayBuffer ? x.slice(0) : (x.buffer as ArrayBuffer).slice(x.byteOffset, x.byteOffset + x.byteLength));
// Binds the wrapped blob to the credential, so a blob can't be swapped onto another record unnoticed.
const aad = (credentialId: string) => new TextEncoder().encode(`yarrow-passkey-v1:${credentialId}`);

/** HKDF-SHA-256(PRF output) -> non-extractable AES-256-GCM key-encryption key. */
export async function kekFromPrf(prf: Uint8Array): Promise<CryptoKey> {
  if (prf.length < 32) throw new Error("Passkey secret is too short.");
  const ikm = await crypto.subtle.importKey("raw", prf as BufferSource, "HKDF", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "HKDF", hash: "SHA-256", salt: new Uint8Array(32), info: HKDF_INFO }, ikm, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}
export async function wrapDataKey(dataKey: Uint8Array, prf: Uint8Array, credentialId: string): Promise<WrappedKey> {
  const kek = await kekFromPrf(prf), iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: aad(credentialId) }, kek, dataKey as BufferSource));
  return { iv: b64(iv), ct: b64(ct) };
}
export async function unwrapDataKey(w: WrappedKey, prf: Uint8Array, credentialId: string): Promise<Uint8Array> {
  const kek = await kekFromPrf(prf);
  try {
    return new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(w.iv), additionalData: aad(credentialId) }, kek, unb64(w.ct)));
  } catch {
    throw new Error("That passkey couldn't unlock these notes. Use your passphrase.");
  }
}

// ---- WebAuthn ----
type PrfOut = { enabled?: boolean; results?: { first?: BufferSource } };
const prfOf = (c: PublicKeyCredential) => (c.getClientExtensionResults() as { prf?: PrfOut }).prf;
const rpId = () => location.hostname;

/** Cheap pre-check. `false` means certainly unsupported; `true` means "worth trying" (the authenticator decides). */
export async function maybeSupported(): Promise<boolean> {
  if (typeof window === "undefined" || !window.isSecureContext || !("PublicKeyCredential" in window) || !navigator.credentials?.create) return false;
  const caps = await (PublicKeyCredential as unknown as { getClientCapabilities?: () => Promise<Record<string, boolean>> }).getClientCapabilities?.().catch(() => undefined);
  if (caps && caps["extension:prf"] === false) return false;
  return true;
}

function friendly(e: unknown): Error {
  if (e instanceof PasskeyUnsupported) return e;
  const name = (e as DOMException)?.name;
  if (name === "NotAllowedError" || name === "AbortError") return new Error("Passkey request was cancelled or timed out.");
  if (name === "InvalidStateError") return new Error("This passkey is already registered here.");
  if (name === "SecurityError") return new Error("Passkeys aren't available on this address.");
  if (name === "NotSupportedError") return new PasskeyUnsupported();
  return e instanceof Error ? e : new Error(String(e));
}

/** Runs get() against one credential and returns its 32-byte PRF output, or null if the authenticator gave none. */
async function evalPrf(credentialId: string, salt: Uint8Array): Promise<Uint8Array | null> {
  const cred = (await navigator.credentials.get({
    publicKey: {
      rpId: rpId(), challenge: crypto.getRandomValues(new Uint8Array(32)), timeout: 60_000, userVerification: "required",
      allowCredentials: [{ type: "public-key", id: unb64url(credentialId) as BufferSource }],
      extensions: { prf: { eval: { first: salt as BufferSource } } },
    },
  })) as PublicKeyCredential | null;
  const first = cred && prfOf(cred)?.results?.first;
  return first ? bytes(first) : null;
}

/** Tells the browser/password manager a passkey is no longer used (best effort; Chrome 132+). */
export function forgetCredential(credentialId: string) {
  const sig = (PublicKeyCredential as unknown as { signalUnknownCredential?: (o: { rpId: string; credentialId: string }) => Promise<void> }).signalUnknownCredential;
  sig?.call(PublicKeyCredential, { rpId: rpId(), credentialId }).catch(() => {});
}

/**
 * Creates a passkey and returns its record, wrapping `dataKey`. Throws PasskeyUnsupported when the browser or
 * authenticator can't produce a PRF output. Some authenticators only return PRF on get(), so we follow up with one.
 */
export async function enrol(dataKey: Uint8Array, appName: string): Promise<PasskeyRecord> {
  if (!(await maybeSupported())) throw new PasskeyUnsupported();
  const prfSalt = crypto.getRandomValues(new Uint8Array(32));
  let cred: PublicKeyCredential | null;
  try {
    cred = (await navigator.credentials.create({
      publicKey: {
        rp: { id: rpId(), name: appName },
        user: { id: crypto.getRandomValues(new Uint8Array(16)), name: `${appName} notes`, displayName: `${appName} private notes` },
        challenge: crypto.getRandomValues(new Uint8Array(32)),
        pubKeyCredParams: [{ type: "public-key", alg: -7 }, { type: "public-key", alg: -257 }],
        authenticatorSelection: { residentKey: "preferred", userVerification: "required" },
        timeout: 60_000, attestation: "none",
        extensions: { prf: { eval: { first: prfSalt as BufferSource } } },
      },
    })) as PublicKeyCredential | null;
  } catch (e) { throw friendly(e); }
  if (!cred) throw new Error("No passkey was created.");
  const credentialId = b64url(new Uint8Array(cred.rawId));
  const ext = prfOf(cred);
  let prf: Uint8Array | null = null;
  try {
    if (ext?.results?.first) prf = bytes(ext.results.first);
    else if (ext && ext.enabled === false) throw new PasskeyUnsupported();
    else prf = await evalPrf(credentialId, prfSalt); // PRF enabled (or unknown) but only evaluated on get()
    if (!prf) throw new PasskeyUnsupported();
    const wrapped = await wrapDataKey(dataKey, prf, credentialId);
    return { v: 1, credentialId, prfSalt: b64(prfSalt), wrapped, createdAt: Date.now() };
  } catch (e) {
    forgetCredential(credentialId); // the passkey we just made is useless here; let the password manager drop it
    throw friendly(e);
  } finally { prf?.fill(0); }
}

/** Asks for the enrolled passkey and returns the unwrapped data key. */
export async function unlock(rec: PasskeyRecord): Promise<Uint8Array> {
  let prf: Uint8Array | null;
  try { prf = await evalPrf(rec.credentialId, unb64(rec.prfSalt)); } catch (e) { throw friendly(e); }
  if (!prf) throw new PasskeyUnsupported();
  try { return await unwrapDataKey(rec.wrapped, prf, rec.credentialId); } finally { prf.fill(0); }
}
