// Local, encrypted storage for notes and stealth keys (IndexedDB, AES-256-GCM).
import { seal, open, type Sealed } from "@pkg/notes/src/crypto";
import { encodeNote, decodeNote, commitmentHex, nullifierHashHex, type Note } from "@pkg/notes/src/note";
import { newStealthKeys, type StealthKeys } from "@pkg/notes/src/stealth";
import { brand } from "@pkg/shared/src/brand";
import * as PK from "./passkey";

export type NoteStatus = "pending_deposit" | "unspent" | "proving" | "submitted" | "spent" | "failed" | "unknown";
export type StoredNote = { note: string; denomId: number; status: NoteStatus; commitment: string; nullifierHash: string; txHash?: string; createdAt: number; backedUp: boolean; error?: string };
export type Wallet = { v: 1; notes: StoredNote[]; stealth: { spend: string; view: string }; received: { stealthAddress: string; creditId: number; key: string }[] };

const DB = "cairn-local", STORE = "kv", KEY = "wallet";
function idb(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
}
async function get<T>(k: string): Promise<T | undefined> {
  const d = await idb();
  return new Promise((res, rej) => { const t = d.transaction(STORE).objectStore(STORE).get(k); t.onsuccess = () => res(t.result); t.onerror = () => rej(t.error); });
}
async function del(k: string) {
  const d = await idb();
  return new Promise<void>((res, rej) => { const t = d.transaction(STORE, "readwrite"); t.objectStore(STORE).delete(k); t.oncomplete = () => res(); t.onerror = () => rej(t.error); });
}
async function put(k: string, v: unknown) {
  const d = await idb();
  return new Promise<void>((res, rej) => { const t = d.transaction(STORE, "readwrite"); t.objectStore(STORE).put(v, k); t.oncomplete = () => res(); t.onerror = () => rej(t.error); });
}

const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
const unhex = (h: string) => Uint8Array.from(h.match(/../g)!.map((x) => parseInt(x, 16)));

// ---- at-rest format ----
// v1 (legacy): the wallet JSON sealed directly with the passphrase (PBKDF2 -> AES-GCM, fresh salt per save).
// v2: a random 256-bit data key encrypts the wallet; the data key is sealed with the passphrase (same PBKDF2
//     600k + AES-GCM as before) and, optionally, wrapped by a passkey (see passkey.ts).
// Why a data key: a passkey needs something stable to wrap. Wrapping the passphrase itself would put a
// passphrase-equivalent secret behind the passkey for every other use (backups default to their own
// passphrase, but users reuse them); wrapping a PBKDF2 output doesn't work because v1 re-salts on every save.
// The data key only ever decrypts this one local vault, so the passkey grants exactly "unlock notes on this
// device" and nothing more. Changing the passphrase re-seals the data key only, so an enrolled passkey stays
// valid; creating a new vault makes a new data key and drops the passkey record. v1 vaults are migrated to
// v2 on the next passphrase unlock.
type VaultV2 = { v: 2; dek: Sealed; iv: string; ciphertext: string };
type Stored = Sealed | VaultV2;
const PASSKEY = "passkey";
const b64 = (b: Uint8Array) => btoa(String.fromCharCode(...b));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const aesKey = (raw: Uint8Array) => crypto.subtle.importKey("raw", raw as BufferSource, "AES-GCM", false, ["encrypt", "decrypt"]);
async function encWallet(w: Wallet, key: CryptoKey) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(JSON.stringify(w))));
  return { iv: b64(iv), ciphertext: b64(ct) };
}
async function decWallet(r: VaultV2, key: CryptoKey): Promise<Wallet> {
  try { return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(r.iv) }, key, unb64(r.ciphertext)))); }
  catch { throw new Error("Your notes couldn't be decrypted. The stored data may be damaged."); }
}
async function openDek(r: VaultV2, pass: string) {
  const d = unhex(await open(r.dek, pass));
  if (d.length !== 32) throw new Error("Unsupported file format.");
  return d;
}

let session: { dek: Uint8Array; key: CryptoKey; dekSealed: Sealed; wallet: Wallet; lastActive: number } | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((f) => f());
export const subscribe = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };
export const isUnlocked = () => !!session;
export const current = () => session?.wallet ?? null;
export const exists = async () => !!(await get<Stored>(KEY));
export function touch() { if (session) session.lastActive = Date.now(); }
export function lock() { session?.dek.fill(0); session = null; emit(); }
setInterval(() => { if (session && Date.now() - session.lastActive > 15 * 60_000) lock(); }, 30_000);

async function begin(dek: Uint8Array, dekSealed: Sealed, wallet: Wallet) {
  session?.dek.fill(0);
  session = { dek, key: await aesKey(dek), dekSealed, wallet, lastActive: Date.now() };
}
async function fresh(w: Wallet, pass: string) {
  const dek = crypto.getRandomValues(new Uint8Array(32));
  await begin(dek, await seal(hex(dek), pass), w);
  await save();
}

export async function create(pass: string) {
  if (pass.length < 10) throw new Error("Use at least 10 characters.");
  const k = newStealthKeys();
  await del(PASSKEY); // a new vault has a new data key; any old passkey record is stale
  await fresh({ v: 1, notes: [], stealth: { spend: hex(k.spend), view: hex(k.view) }, received: [] }, pass);
  emit();
}
export async function unlock(pass: string) {
  const s = await get<Stored>(KEY);
  if (!s) throw new Error("No local wallet yet.");
  if (s.v === 2) {
    const dek = await openDek(s, pass);
    const key = await aesKey(dek);
    const w = await decWallet(s, key);
    await begin(dek, s.dek, w);
  } else {
    const w = JSON.parse(await open(s, pass)) as Wallet;
    await del(PASSKEY); // cannot be valid for a v1 vault
    await fresh(w, pass); // migrate v1 -> v2
  }
  emit();
}
async function save() {
  if (!session) throw new Error("Locked.");
  const v: VaultV2 = { v: 2, dek: session.dekSealed, ...(await encWallet(session.wallet, session.key)) };
  await put(KEY, v);
}
/** Re-seals the data key under a new passphrase. An enrolled passkey keeps working (it wraps the same data key). */
export async function changePassphrase(oldPass: string, newPass: string) {
  if (!session) throw new Error("Unlock your notes first.");
  if (newPass.length < 10) throw new Error("Use at least 10 characters.");
  const s = await get<Stored>(KEY);
  if (!s || s.v !== 2) throw new Error("Unlock your notes first.");
  const d = await openDek(s, oldPass);
  const same = d.every((x, i) => x === session!.dek[i]); d.fill(0);
  if (!same) throw new Error("Wrong passphrase, or the file was changed.");
  session.dekSealed = await seal(hex(session.dek), newPass);
  session.lastActive = Date.now();
  await save();
}

// ---- passkey unlock (additional to the passphrase; see passkey.ts) ----
export async function passkeyRecord(): Promise<PK.PasskeyRecord | null> {
  const [rec, s] = await Promise.all([get<PK.PasskeyRecord>(PASSKEY), get<Stored>(KEY)]);
  if (!rec) return null;
  if (!s || s.v !== 2) { await del(PASSKEY); return null; } // vault gone or legacy: record is stale
  return rec;
}
export async function addPasskey() {
  if (!session) throw new Error("Unlock your notes first.");
  const old = await get<PK.PasskeyRecord>(PASSKEY);
  const rec = await PK.enrol(session.dek, brand.name);
  await put(PASSKEY, rec);
  if (old && old.credentialId !== rec.credentialId) PK.forgetCredential(old.credentialId);
  emit();
  return rec;
}
export async function removePasskey() {
  const rec = await get<PK.PasskeyRecord>(PASSKEY);
  await del(PASSKEY);
  if (rec) PK.forgetCredential(rec.credentialId);
  emit();
}
export async function unlockWithPasskey() {
  const rec = await passkeyRecord();
  if (!rec) throw new Error("No passkey is set up on this device.");
  const s = (await get<Stored>(KEY)) as VaultV2;
  const dek = await PK.unlock(rec);
  try {
    const w = await decWallet(s, await aesKey(dek));
    await begin(dek, s.dek, w);
  } catch (e) { dek.fill(0); throw e; }
  emit();
}
export async function mutate(f: (w: Wallet) => void) { if (!session) throw new Error("Unlock your notes first."); f(session.wallet); session.lastActive = Date.now(); await save(); emit(); }
export const stealthKeys = (): StealthKeys => { const w = current(); if (!w) throw new Error("Locked."); return { spend: unhex(w.stealth.spend), view: unhex(w.stealth.view) }; };

export function toStored(n: Note, status: NoteStatus): StoredNote {
  return { note: encodeNote(n, brand.notePrefix), denomId: n.denomId, status, commitment: commitmentHex(n), nullifierHash: nullifierHashHex(n), createdAt: Date.now(), backedUp: false };
}
export const parse = (s: string) => decodeNote(s, [brand.notePrefix, ...brand.legacyNotePrefixes]);

// ---- backups ----
export async function exportBackup(pass: string) {
  const w = current(); if (!w) throw new Error("Unlock first.");
  const s = await seal(JSON.stringify(w), pass);
  return JSON.stringify({ ...s, count: w.notes.length, createdAt: new Date().toISOString() });
}
export async function importBackup(text: string, pass: string) {
  let parsed: Sealed;
  try { parsed = JSON.parse(text); } catch { throw new Error("That is not a backup file."); }
  const w = JSON.parse(await open(parsed, pass)) as Wallet;
  if (w.v !== 1 || !Array.isArray(w.notes)) throw new Error("Unsupported backup version.");
  await mutate((cur) => {
    for (const n of w.notes) if (!cur.notes.some((x) => x.commitment === n.commitment)) cur.notes.push(n);
    for (const r of w.received ?? []) if (!cur.received.some((x) => x.creditId === r.creditId)) cur.received.push(r);
  });
  return w.notes.length;
}
