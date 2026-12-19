// Spending limit: per-asset daily limit (rolling 24h), the fast delay for within-limit withdrawals, and pending increases.
import { useEffect, useState } from "react";
import type { Hex } from "viem";
import { assetByAddress, assets } from "@pkg/shared/src/tokens";
import { LIMITS, previewDelay } from "@pkg/shared/src/safe_v2";
import { Card, Eyebrow, Button, Badge, Drawer, Field, Input, Meter, useToast, inputCls } from "./ui";
import { fmtUnits, parseUnits, humanDelay, dur } from "../lib/format";
import { ownerAction } from "../lib/safeOps";
import { play } from "../lib/audio";

export type LimitRow = { asset: string; limit: string | null; used24h: string; pending: { limit: string; effectiveAt: number } | null };
export type LimitsView = {
  vault: string; delay: number; state: string; fastDelay: number; effectiveFastDelay: number;
  pendingFastDelay: { fastDelay: number; effectiveAt: number } | null; limits: LimitRow[];
};
type Sign = (m: string) => Promise<Hex>;
const FAST = [10 * 60, 30 * 60, 3600, 6 * 3600];

function useNow() {
  const [t, setT] = useState(Date.now() / 1000);
  useEffect(() => { const i = setInterval(() => setT(Date.now() / 1000), 1000); return () => clearInterval(i); }, []);
  return t;
}
const sym = (a: string) => assetByAddress(a)?.symbol ?? "?";
const fmt = (raw: string, a: string) => fmtUnits(raw, assetByAddress(a)?.decimals ?? 18);

export function LimitsCard({ d, isOwner, sign, onChanged }: { d: LimitsView; isOwner: boolean; sign: Sign; onChanged: () => void }) {
  const toast = useToast();
  const now = useNow();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const act = async (label: string, kind: string, fields: Record<string, unknown>) => {
    setBusy(label);
    try { await ownerAction(sign, d.vault, kind, kind, fields); toast({ text: `${label}: done.`, tone: "safe" }); play("step"); onChanged(); }
    catch (e) { toast({ text: (e as Error).message, tone: "danger" }); play("error"); }
    finally { setBusy(null); }
  };
  const rows = d.limits.filter((l) => l.limit || l.pending);
  const capped = d.effectiveFastDelay < d.fastDelay;
  return (
    <>
    <Card className="flex h-full flex-col">
      <div className="flex items-start justify-between gap-3">
        <div><Eyebrow>Spending limit</Eyebrow>
          <p className="mt-2 text-[14px] text-muted">Withdrawals within the daily limit unlock after <span className="mono text-ink">{humanDelay(d.effectiveFastDelay)}</span>. Anything above waits the full <span className="mono text-ink">{humanDelay(d.delay)}</span>.</p></div>
        {isOwner && <Button size="sm" variant="ghost" onClick={() => setOpen(true)}>Edit</Button>}
      </div>
      {rows.length === 0 ? <p className="mt-5 rounded-[10px] border border-dashed border-line p-4 text-[14px] text-faint">No daily limit set. Every withdrawal waits the full delay.</p> : (
        <ul className="mt-5 space-y-4">{rows.map((l) => {
          const lim = l.limit ? BigInt(l.limit) : 0n, used = BigInt(l.used24h);
          const pct = lim ? Number((used * 1000n) / lim) / 10 : 0;
          return (
            <li key={l.asset}>
              <div className="flex items-baseline justify-between gap-3">
                <span className="font-semibold">{sym(l.asset)}</span>
                {l.limit ? <span className="mono text-[13px]"><span className="text-ink">{fmt(l.used24h, l.asset)}</span><span className="text-faint"> used of {fmt(l.limit, l.asset)} / 24h</span></span> : <span className="mono-s text-faint">no limit yet</span>}
              </div>
              {l.limit && <div className="mt-2"><Meter value={Math.min(pct, 100)} max={100} tone={pct >= 100 ? "danger" : pct >= 75 ? "warn" : "safe"} /></div>}
              {l.pending && (
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-warn/40 px-3 py-2 text-[13px]">
                  <span>Increase to <span className="mono">{fmt(l.pending.limit, l.asset)} {sym(l.asset)}</span> {now < l.pending.effectiveAt ? <>in <span className="mono">{dur(l.pending.effectiveAt - now)}</span></> : "ready"}</span>
                  {isOwner && <span className="flex gap-2">
                    <Button size="sm" variant="ghost" busy={busy === "Cancel increase"} onClick={() => act("Cancel increase", "cancel_limit", { asset: l.asset })}>Cancel</Button>
                    <Button size="sm" disabled={now < l.pending.effectiveAt} busy={busy === "Apply increase"} onClick={() => act("Apply increase", "apply_limit", { asset: l.asset })}>Apply</Button>
                  </span>}
                </div>
              )}
            </li>);
        })}</ul>
      )}
      <dl className="mt-5 space-y-2 border-t border-line pt-4 text-[14px]">
        <div className="flex justify-between gap-3"><dt className="text-muted">Fast delay</dt><dd className="mono">{humanDelay(d.fastDelay)}{capped && <span className="text-faint"> (capped at {humanDelay(d.delay)})</span>}</dd></div>
        {d.pendingFastDelay && <div className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-warn/40 px-3 py-2 text-[13px]">
          <span>Fast delay → <span className="mono">{humanDelay(d.pendingFastDelay.fastDelay)}</span> {now < d.pendingFastDelay.effectiveAt ? <>in <span className="mono">{dur(d.pendingFastDelay.effectiveAt - now)}</span></> : "ready"}</span>
          {isOwner && <span className="flex gap-2">
            <Button size="sm" variant="ghost" busy={busy === "Cancel change"} onClick={() => act("Cancel change", "cancel_fast_delay", {})}>Cancel</Button>
            <Button size="sm" disabled={now < d.pendingFastDelay.effectiveAt} busy={busy === "Apply change"} onClick={() => act("Apply change", "apply_fast_delay", {})}>Apply</Button>
          </span>}
        </div>}
      </dl>
      {(rows.some((l) => l.pending) || d.pendingFastDelay) && <p className="mt-3 text-[13px] text-faint">Didn't propose this? Someone has your owner key. Freeze and sweep.</p>}
    </Card>
    <LimitsDrawer open={open} onClose={() => setOpen(false)} d={d} sign={sign} onChanged={onChanged} />
    </>
  );
}

function LimitsDrawer({ open, onClose, d, sign, onChanged }: { open: boolean; onClose: () => void; d: LimitsView; sign: Sign; onChanged: () => void }) {
  const toast = useToast();
  const [asset, setAsset] = useState(d.limits[0]?.asset ?? (assets[1].address as string).toLowerCase());
  const [amt, setAmt] = useState(""), [err, setErr] = useState<string | null>(null), [busy, setBusy] = useState<string | null>(null);
  const a = assetByAddress(asset);
  const row = d.limits.find((l) => l.asset === asset.toLowerCase());
  const current = row?.limit ? BigInt(row.limit) : 0n;
  let raw: bigint | null = null;
  try { raw = amt ? parseUnits(amt, a?.decimals ?? 18) : null; } catch { raw = null; }
  const wait = humanDelay(Math.max(48 * 3600, d.delay));
  const go = async (label: string, kind: string, fields: Record<string, unknown>, msg: string) => {
    setErr(null); setBusy(label);
    try { await ownerAction(sign, d.vault, kind, kind, fields); toast({ text: msg, tone: "safe" }); play("step"); onChanged(); onClose(); setAmt(""); }
    catch (e) { setErr((e as Error).message); play("error"); }
    finally { setBusy(null); }
  };
  const raising = raw !== null && raw > current;
  return (
    <Drawer open={open} onClose={onClose} title="Spending limit">
      <div className="space-y-5">
        <p className="text-[14px] text-muted">Lowering a limit or lengthening the fast delay applies now. Raising a limit or shortening the fast delay waits {wait} and alerts your guardian channels, so a stolen owner key can't lift it on the spot.</p>
        <Field label="Asset"><select className={inputCls} value={asset} onChange={(e) => setAsset(e.target.value.toLowerCase())}>
          {assets.map((x) => <option key={x.address} value={x.address.toLowerCase()}>{x.symbol} · {x.name}</option>)}</select></Field>
        <Field label="Daily limit (rolling 24 hours)" hint={<>Current: <span className="mono">{row?.limit ? `${fmt(row.limit, asset)} ${a?.symbol}` : "none"}</span>. Enter 0 to remove.</>}>
          <Input inputMode="decimal" className="mono" placeholder="0.00" value={amt} onChange={(e) => setAmt(e.target.value)} />
        </Field>
        <Button busy={busy === "limit"} disabled={raw === null}
          onClick={() => go("limit", "set_limit", { asset: asset.toLowerCase(), limit: raw!.toString() }, raising ? `Increase proposed. It can be applied in ${wait}.` : "Limit updated.")}>
          {raw === null ? "Set limit" : raising ? `Propose increase (waits ${wait})` : raw === 0n ? "Remove limit now" : "Lower limit now"}
        </Button>
        <div className="border-t border-line pt-5">
          <div className="label text-muted">Fast delay</div>
          <p className="mt-1 text-[13px] text-faint">Current: <span className="mono">{humanDelay(d.fastDelay)}</span>. Minimum {humanDelay(LIMITS.minFastDelay)}; never longer than the Safe's delay.</p>
          <div className="mt-3 flex flex-wrap gap-2">{FAST.filter((x) => x !== d.fastDelay).map((x) => (
            <Button key={x} size="sm" variant="ghost" busy={busy === `fd${x}`}
              onClick={() => go(`fd${x}`, "set_fast_delay", { fastDelay: x }, x > d.fastDelay ? "Fast delay updated." : `Change proposed. It can be applied in ${wait}.`)}>
              {humanDelay(x)}{x < d.fastDelay ? " (proposal)" : ""}
            </Button>))}</div>
        </div>
        {err && <p className="text-danger" role="alert">{err}</p>}
      </div>
    </Drawer>
  );
}

/** Line shown in the request drawer before signing: which delay this request will get. Preview only; the server decides. */
export function DelayPreview({ d, asset, amount }: { d: LimitsView; asset: string; amount: bigint | null }) {
  const row = d.limits.find((l) => l.asset === asset.toLowerCase());
  const limit = row?.limit ? BigInt(row.limit) : null, used = BigInt(row?.used24h ?? "0");
  const p = previewDelay({ amount: amount ?? 0n, limit, used24h: used, fastDelay: d.fastDelay, delay: d.delay });
  const left = limit !== null ? (limit > used ? limit - used : 0n) : null;
  return (
    <div className={`rounded-[10px] border px-3 py-2.5 text-[14px] ${p.fast ? "border-safe/40" : "border-line"}`}>
      <div className="flex items-center justify-between gap-2">
        <span>{p.fast ? "Fast delay" : "Full delay"}: unlocks after <span className="mono whitespace-nowrap">{humanDelay(p.delay)}</span></span>
        <span className="shrink-0 whitespace-nowrap"><Badge tone={p.fast ? "safe" : "neutral"}>{p.fast ? "within limit" : limit === null ? "no limit" : "above limit"}</Badge></span>
      </div>
      {left !== null && <div className="mono-s mt-1 text-faint">{fmt(left.toString(), asset)} {sym(asset)} left in today's limit · preview, the server decides</div>}
    </div>
  );
}
