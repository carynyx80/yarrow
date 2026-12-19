import { keccak256, encodePacked, type Hex } from "viem";
import { brand } from "@pkg/shared/src/brand";
import { ownerMessage, type OwnerAction } from "@pkg/shared/src/messages";
import { seal, open, type Sealed } from "@pkg/notes/src/crypto";
import { masterToWords, wordsToMaster } from "@pkg/pq/src/mnemonic";
import { pqTree } from "./workers";
import { api } from "./api";

export const predictVault = (owner: string, salt: string) => ("0x" + keccak256(encodePacked(["address", "bytes32"], [owner as Hex, salt as Hex])).slice(26)).toLowerCase();
export const randomSalt = () => ("0x" + Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, "0")).join("")) as Hex;

export async function signOwner(signMessage: (m: string) => Promise<Hex>, a: OwnerAction) {
  const issuedAt = Math.floor(Date.now() / 1000);
  const signature = await signMessage(ownerMessage(a, issuedAt, brand.name));
  return { issuedAt, signature };
}

/** Run an owner action: fetch the current nonce, sign, submit. `fields` are signed (order matters: it must match the
 *  server's action object); `extra` is sent but not signed (e.g. push subscription keys). */
export async function ownerAction<T = any>(signMessage: (m: string) => Promise<Hex>, vault: string, kind: string, action: string, fields: Record<string, unknown>, extra: Record<string, unknown> = {}): Promise<T> {
  const v = await api<{ ownerNonce: number }>(`/v1/safe/${vault}`);
  const a = { action, vault: vault.toLowerCase(), nonce: v.ownerNonce, ...fields } as OwnerAction;
  const sig = await signOwner(signMessage, a);
  return api<T>(`/v1/safe/action/${kind}`, { method: "POST", json: { vault, nonce: v.ownerNonce, ...fields, ...extra, ...sig } });
}

// ---------- guardian alerts ----------
export type GuardianSub = { id: number; channel: "email" | "push" | "webhook"; label: string; createdAt: string; lastStatus: string | null; lastSentAt: string | null; endpointHash?: string };
export type GuardianView = { channels: { email: boolean; push: boolean; webhook: boolean }; vapidPublicKey: string | null; subscriptions: GuardianSub[] };

/** Mirror of the server's target normalisation, so the signed text matches what the server stores. */
export function normaliseTarget(channel: string, target: string) {
  const t = target.trim();
  if (channel === "email") return t.toLowerCase();
  try { return new URL(t).toString(); } catch { return t; }
}
export const pushSupported = () => typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
const b64ToBytes = (b64: string) => {
  const s = atob((b64 + "=".repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
};
/** Register /sw.js and subscribe this browser to push. Asks for notification permission. */
export async function browserPushSubscription(vapidPublicKey: string) {
  if (!pushSupported()) throw new Error("This browser does not support push notifications.");
  const perm = await Notification.requestPermission();
  if (perm !== "granted") throw new Error("Notifications are blocked for this site. Allow them in your browser settings.");
  const reg = await navigator.serviceWorker.register("/sw.js");
  await navigator.serviceWorker.ready;
  const key = b64ToBytes(vapidPublicKey);
  let sub = await reg.pushManager.getSubscription();
  if (sub) {
    const cur = sub.options.applicationServerKey ? new Uint8Array(sub.options.applicationServerKey) : null;
    if (!cur || cur.length !== key.length || cur.some((b, i) => b !== key[i])) { await sub.unsubscribe(); sub = null; }
  }
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  const j = sub.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } };
  return { endpoint: j.endpoint, keys: j.keys };
}
/** sha256(endpoint) prefix of this browser's current push subscription, to mark "this browser" in the list. */
export async function currentEndpointHash() {
  if (!pushSupported()) return null;
  const reg = await navigator.serviceWorker.getRegistration("/sw.js").catch(() => undefined);
  const sub = await reg?.pushManager.getSubscription();
  if (!sub) return null;
  const d = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(sub.endpoint)));
  return Array.from(d, (b) => b.toString(16).padStart(2, "0")).join("").slice(0, 16);
}

export type Bundle = Sealed & { kind: "recovery-bundle"; chainId: number; vault: string; epoch: number; root: string; nextLeaf: number };
export async function makeBundle(words: string, pass: string, vault: string, epoch: number, root: string, nextLeaf = 0): Promise<Bundle> {
  const s = await seal(JSON.stringify({ words }), pass);
  return { ...s, kind: "recovery-bundle", chainId: 4663, vault, epoch, root, nextLeaf };
}
export async function openBundle(text: string, pass: string): Promise<{ master: Uint8Array; bundle: Bundle }> {
  let b: Bundle;
  try { b = JSON.parse(text); } catch { throw new Error("That is not a recovery bundle file."); }
  if (b.kind !== "recovery-bundle") throw new Error("That is not a recovery bundle file.");
  const { words } = JSON.parse(await open(b, pass));
  return { master: wordsToMaster(words), bundle: b };
}
export const download = (name: string, text: string) => {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};

export function printSheet(words: string, vault: string, epoch: number, root: string) {
  const w = window.open("", "_blank", "noopener=no");
  if (!w) throw new Error("Allow pop-ups to print the recovery sheet.");
  const grid = words.split(" ").map((x, i) => `<div style="padding:8px 10px;border:1px solid #ccc;border-radius:6px;font:14px ui-monospace,monospace"><span style="color:#888">${String(i + 1).padStart(2, "0")}</span> ${x}</div>`).join("");
  w.document.write(`<!doctype html><title>${brand.name} recovery sheet</title><body style="font:14px system-ui;padding:32px;color:#111">
  <h1 style="font:28px Georgia,serif;margin:0">${brand.name} Safe recovery sheet</h1>
  <p>Keep this offline. Anyone with these 24 words can sweep the Safe below. Nobody can restore them for you.</p>
  <p style="font:12px ui-monospace,monospace">Safe ${vault}<br>Epoch ${epoch}<br>Root ${root}</p>
  <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin:20px 0">${grid}</div>
  <p>If a withdrawal you did not make appears, open the Safe's Freeze &amp; Sweep page on a clean device and enter these words.</p></body>`);
  w.document.close(); w.focus(); w.print();
}

const counterKey = (vault: string, epoch: number) => `brand.pq.next.${vault.toLowerCase()}.${epoch}`;
export const localCounter = (vault: string, epoch: number) => Number(localStorage.getItem(counterKey(vault, epoch)) ?? "0");
/** Lowest leaf that is unused on the server and not below the local counter. */
export function pickLeaf(vault: string, epoch: number, used: number[], bundleNext = 0) {
  const set = new Set(used);
  let l = Math.max(localCounter(vault, epoch), bundleNext);
  while (set.has(l)) l++;
  if (l >= 1024) throw new Error("All 1,024 one-time recovery keys are used. Rotate to a new recovery key.");
  return l;
}
export const advanceCounter = (vault: string, epoch: number, leaf: number) => localStorage.setItem(counterKey(vault, epoch), String(leaf + 1));

/** Build the tree for (vault, epoch), check it against the expected root, and sign one digest. */
export async function pqSign(master: Uint8Array, vault: string, epoch: number, expectedRoot: string, leaf: number, digest: Uint8Array, onProgress?: (n: number) => void) {
  const r = await pqTree({ master, chainId: 4663, vault: vault.toLowerCase(), epoch, signLeaf: leaf, digest }, onProgress);
  if (r.root.toLowerCase() !== expectedRoot.toLowerCase()) throw new Error("These recovery words do not match this Safe's recovery key (wrong words, or an older epoch).");
  return r.signature!;
}
export { masterToWords, wordsToMaster };
