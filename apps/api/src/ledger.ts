// Append-only, hash-chained ledger of every state change. The head hash is published on /proof.
import { keccak256, toHex } from "viem";
import type { Q } from "./db";
const GENESIS = "0x" + "00".repeat(32);
const canon = (v: unknown): string =>
  v === null || typeof v !== "object" ? JSON.stringify(typeof v === "bigint" ? v.toString() : v)
    : Array.isArray(v) ? "[" + v.map(canon).join(",") + "]"
    : "{" + Object.keys(v as object).sort().map((k) => JSON.stringify(k) + ":" + canon((v as Record<string, unknown>)[k])).join(",") + "}";

export async function append(c: Q, kind: string, data: Record<string, unknown>) {
  const { rows } = await c.query("SELECT hash FROM ledger_events ORDER BY id DESC LIMIT 1 FOR UPDATE");
  const prev = rows[0]?.hash ?? GENESIS;
  const body = canon({ kind, data });
  const hash = keccak256(toHex(prev + body));
  const plain = JSON.parse(JSON.stringify(data, (_k, v) => (typeof v === "bigint" ? v.toString() : v)));
  await c.query("INSERT INTO ledger_events (kind, data, prev_hash, hash) VALUES ($1,$2,$3,$4)", [kind, plain, prev, hash]);
  return hash;
}
export async function verifyChain(c: Q) {
  const { rows } = await c.query("SELECT kind, data, prev_hash, hash FROM ledger_events ORDER BY id");
  let prev = GENESIS;
  for (const r of rows) {
    if (r.prev_hash !== prev) return { ok: false, count: rows.length, head: prev };
    const h = keccak256(toHex(prev + canon({ kind: r.kind, data: r.data })));
    if (h !== r.hash) return { ok: false, count: rows.length, head: prev };
    prev = h;
  }
  return { ok: true, count: rows.length, head: prev };
}
