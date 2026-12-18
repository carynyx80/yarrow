// Local, passphrase-encrypted storage for notes and stealth keys (IndexedDB, AES-256-GCM).
import { seal, open, type Sealed } from "@pkg/notes/src/crypto";
import { encodeNote, decodeNote, commitmentHex, nullifierHashHex, type Note } from "@pkg/notes/src/note";
import { newStealthKeys, type StealthKeys } from "@pkg/notes/src/stealth";
import { brand } from "@pkg/shared/src/brand";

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
async function put(k: string, v: unknown) {
  const d = await idb();
  return new Promise<void>((res, rej) => { const t = d.transaction(STORE, "readwrite"); t.objectStore(STORE).put(v, k); t.oncomplete = () => res(); t.onerror = () => rej(t.error); });
}

const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
const unhex = (h: string) => Uint8Array.from(h.match(/../g)!.map((x) => parseInt(x, 16)));

let session: { pass: string; wallet: Wallet; lastActive: number } | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((f) => f());
export const subscribe = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };
export const isUnlocked = () => !!session;
export const current = () => session?.wallet ?? null;
export const exists = async () => !!(await get<Sealed>(KEY));
export function touch() { if (session) session.lastActive = Date.now(); }
export function lock() { session = null; emit(); }
setInterval(() => { if (session && Date.now() - session.lastActive > 15 * 60_000) lock(); }, 30_000);

export async function create(pass: string) {
  if (pass.length < 10) throw new Error("Use at least 10 characters.");
  const k = newStealthKeys();
  const w: Wallet = { v: 1, notes: [], stealth: { spend: hex(k.spend), view: hex(k.view) }, received: [] };
  session = { pass, wallet: w, lastActive: Date.now() };
  await save(); emit();
}
export async function unlock(pass: string) {
  const s = await get<Sealed>(KEY);
  if (!s) throw new Error("No local wallet yet.");
  const w = JSON.parse(await open(s, pass)) as Wallet;
  session = { pass, wallet: w, lastActive: Date.now() };
  emit();
}
async function save() { if (!session) throw new Error("Locked."); await put(KEY, await seal(JSON.stringify(session.wallet), session.pass)); }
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
