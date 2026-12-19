// "Split & schedule": random per-part delays (picked on this device), a preview, and a status view of scheduled payouts.
import { useEffect, useState } from "react";
import { denomById } from "@pkg/shared/src/tokens";
import { SCHEDULE_WINDOWS, MAX_SCHEDULE_DELAY_SEC } from "@pkg/shared/src/cash_v2";
import { Card, Eyebrow, Badge, Addr, TxLink, Button, Empty } from "./ui";
import { api } from "../lib/api";
import * as local from "../lib/vault";
import { localTime, humanDelay } from "../lib/format";

export type ScheduledPart = { batch: string; nullifierHash: string; denomId: number; recipient: string; delaySeconds: number; notBefore: string; createdAt: number };
type WithSchedule = { cashSchedule?: ScheduledPart[] };

/** Scheduled parts are tracked inside the encrypted local wallet, next to the notes. */
export const scheduledParts = (): ScheduledPart[] => ((local.current() as WithSchedule | null)?.cashSchedule ?? []);
export const recordScheduled = (p: ScheduledPart) => local.mutate((w) => { const x = w as WithSchedule; x.cashSchedule = [...(x.cashSchedule ?? []), p]; });
const forget = (hashes: string[]) => local.mutate((w) => { const x = w as WithSchedule; x.cashSchedule = (x.cashSchedule ?? []).filter((p) => !hashes.includes(p.nullifierHash)); });

/** Uniform random integer in [min, max] from crypto.getRandomValues (rejection sampling, no modulo bias). */
export function randomDelay(min: number, max: number): number {
  const lo = Math.max(0, Math.floor(min)), hi = Math.min(MAX_SCHEDULE_DELAY_SEC, Math.floor(max));
  const span = hi - lo + 1, limit = Math.floor(0x1_0000_0000 / span) * span;
  const b = new Uint32Array(1);
  for (;;) { crypto.getRandomValues(b); if (b[0] < limit) return lo + (b[0] % span); }
}
export const randomDelays = (n: number, windowId: string) => {
  const w = SCHEDULE_WINDOWS.find((x) => x.id === windowId) ?? SCHEDULE_WINDOWS[1];
  return Array.from({ length: n }, () => randomDelay(w.min, w.max));
};
export const fmtDelay = (s: number) => s >= 3600 ? `${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min` : humanDelay(Math.max(60, Math.round(s / 60) * 60));

type JobStatus = { status: string; txHash?: string | null; notBefore?: string | null };

/** Upcoming and recent scheduled payouts made from this device, with live server status. */
export function ScheduleStatus() {
  const [parts, setParts] = useState<ScheduledPart[]>(scheduledParts);
  const [st, setSt] = useState<Record<string, JobStatus>>({});
  const [tick, setTick] = useState(0);
  useEffect(() => local.subscribe(() => setParts(scheduledParts())), []);
  useEffect(() => {
    let alive = true;
    (async () => {
      for (const p of parts) {
        try { const s = await api<JobStatus>(`/v1/relay/jobs/${p.nullifierHash}`); if (alive) setSt((m) => ({ ...m, [p.nullifierHash]: s })); } catch { /* shown as unknown */ }
      }
    })();
    const t = setInterval(() => setTick((x) => x + 1), 60_000);
    return () => { alive = false; clearInterval(t); };
  }, [parts.length, tick]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!parts.length) return null;
  const sorted = [...parts].sort((a, b) => Date.parse(a.notBefore) - Date.parse(b.notBefore));
  const paid = sorted.filter((p) => st[p.nullifierHash]?.status === "paid").map((p) => p.nullifierHash);
  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Eyebrow>Scheduled payouts</Eyebrow>
        {paid.length > 0 && <Button size="sm" variant="ghost" onClick={() => forget(paid)}>Clear paid</Button>}
      </div>
      <p className="mt-2 text-[13px] text-faint">Tracked on this device only. The notes are already spent; each payout leaves the company wallet no earlier than its time.</p>
      {!sorted.length ? <Empty title="Nothing scheduled." /> : (
        <ul className="mt-4 space-y-2">{sorted.map((p) => {
          const d = denomById(p.denomId), s = st[p.nullifierHash];
          const due = Date.parse(p.notBefore) <= Date.now();
          const label = s?.status === "paid" ? "paid" : s?.status === "scheduled" || (!s && !due) ? "scheduled" : s ? s.status.replace("_", " ") : "unknown";
          return (
            <li key={p.nullifierHash} className="flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-line px-4 py-3">
              <div><div className="mono">{d?.label} {d?.symbol} <span className="text-faint">→</span> <Addr a={p.recipient} /></div><div className="mono-s text-faint">not before {localTime(Date.parse(p.notBefore) / 1000)}</div></div>
              <span className="flex items-center gap-2"><Badge tone={label === "paid" ? "safe" : label === "scheduled" ? "info" : "warn"}>{label}</Badge>{s?.txHash && <TxLink h={s.txHash} />}</span>
            </li>);
        })}</ul>
      )}
    </Card>
  );
}
