import { useState } from "react";
import { assetByAddress } from "@pkg/shared/src/tokens";
import { COMPANY_WALLET } from "@pkg/shared/src/params";
import { PageHeader, Card, Button, Field, Input, Badge, Addr, TxLink, Empty, ErrorState, useToast } from "../components/ui";
import { api, type ApiErr } from "../lib/api";
import { useWallet, waitForTx } from "../lib/wallet";
import { fmtUnits, localTime } from "../lib/format";
import { RevenueContractCard, DelistCard } from "../components/OperatorMarket";

type Payout = { id: number; kind: string; asset: string; amount: string; to_address: string; status: string; tx_hash: string | null; created_at: string; last_error: string | null; not_before: string | null; due?: boolean };
const isDue = (p: Payout) => p.due ?? (!p.not_before || Date.parse(p.not_before) <= Date.now());

export default function Operator() {
  const w = useWallet();
  const toast = useToast();
  const [token, setToken] = useState(() => sessionStorage.getItem("op.token") ?? "");
  const [list, setList] = useState<Payout[] | null>(null);
  const [err, setErr] = useState<ApiErr | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const [manual, setManual] = useState<Record<number, string>>({});
  const auth = { authorization: `Bearer ${token}` };
  const load = async () => {
    setErr(null);
    try { const r = await api<{ payouts: Payout[] }>("/v1/operator/payouts", { headers: auth }); setList(r.payouts); sessionStorage.setItem("op.token", token); }
    catch (e) { setErr(e as ApiErr); }
  };
  const confirm = async (id: number, txHash: string) => {
    await api(`/v1/operator/payouts/${id}/confirm`, { method: "POST", headers: auth, json: { txHash } });
    toast({ text: `Payout #${id} recorded as paid.`, tone: "safe", tx: txHash }); await load();
  };
  const pay = async (p: Payout) => {
    setBusy(p.id);
    try {
      if (w.address?.toLowerCase() !== COMPANY_WALLET) throw new Error("Connect the company wallet to pay.");
      const h = await w.sendPlain(p.asset, BigInt(p.amount), p.to_address);
      await waitForTx(h);
      await confirm(p.id, h);
    } catch (e) { toast({ text: (e as Error).message, tone: "danger" }); } finally { setBusy(null); }
  };
  const backup = async () => {
    try {
      const res = await fetch("/v1/operator/backup", { headers: auth });
      if (!res.ok) throw new Error(res.status === 401 ? "Operator token required." : `Backup failed (${res.status}).`);
      const blob = await res.blob();
      const name = /filename="([^"]+)"/.exec(res.headers.get("content-disposition") ?? "")?.[1] ?? "yarrow-backup.json";
      const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; a.click(); URL.revokeObjectURL(a.href);
      toast({ text: "Backup downloaded. Store it somewhere safe and offline.", tone: "safe" });
    } catch (e) { toast({ text: (e as Error).message, tone: "danger" }); }
  };
  const open = list?.filter((p) => p.status !== "paid" && isDue(p)) ?? [];
  const later = (list?.filter((p) => p.status !== "paid" && !isDue(p)) ?? []).sort((a, b) => Date.parse(a.not_before!) - Date.parse(b.not_before!));
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Company wallet" title="Operator payouts">Pay queued withdrawals from <span className="mono">{COMPANY_WALLET}</span>. Each payment is verified on chain before it is marked paid.</PageHeader>
      <Card>
        <form className="flex flex-col gap-3 sm:flex-row sm:items-end" onSubmit={(e) => { e.preventDefault(); load(); }}>
          <div className="flex-1"><Field label="Operator token"><Input type="password" value={token} onChange={(e) => setToken(e.target.value)} autoComplete="off" /></Field></div>
          <Button type="submit">Load payouts</Button>
          <Button type="button" variant="ghost" onClick={backup} disabled={!token}>Download backup</Button>
        </form>
        <div className="mt-3"><ErrorState error={err} /></div>
      </Card>
      <RevenueContractCard token={token} />
      <DelistCard token={token} />
      {list && (open.length === 0 ? <Empty title={later.length ? "No payouts due yet." : "No payouts waiting."} /> : (
        <div className="space-y-2">{open.map((p) => { const a = assetByAddress(p.asset); return (
          <Card key={p.id}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div><div className="mono text-[16px]">{fmtUnits(p.amount, a?.decimals ?? 18)} {a?.symbol}</div><div className="text-[13px] text-muted">#{p.id} · {p.kind} · to <Addr a={p.to_address} /></div></div>
              <div className="flex items-center gap-2"><Badge tone="warn">{p.status.replace("_", " ")}</Badge><Button size="sm" busy={busy === p.id} onClick={() => pay(p)}>Pay from connected wallet</Button></div>
            </div>
            <div className="mt-3 flex flex-col gap-2 sm:flex-row">
              <Input className="mono" placeholder="…or paste a payout tx hash" value={manual[p.id] ?? ""} onChange={(e) => setManual({ ...manual, [p.id]: e.target.value })} />
              <Button size="sm" variant="ghost" onClick={() => confirm(p.id, manual[p.id]).catch((e) => toast({ text: e.message, tone: "danger" }))}>Record</Button>
            </div>
            {p.last_error && <p className="mono-s mt-2 text-danger">{p.last_error}</p>}
          </Card>); })}</div>
      ))}
      {later.length > 0 && (
        <Card>
          <div className="eyebrow">Scheduled, not due yet</div>
          <p className="mt-2 text-[13px] text-faint">These were requested with a delay. They can't be paid or recorded before their time, by the operator or the automatic sender.</p>
          <ul className="mt-3 space-y-1">{later.map((p) => { const a = assetByAddress(p.asset); return (
            <li key={p.id} className="flex flex-wrap justify-between gap-2 text-[13px] text-faint"><span className="mono">#{p.id} {fmtUnits(p.amount, a?.decimals ?? 18)} {a?.symbol} · to {p.to_address.slice(0, 6)}…{p.to_address.slice(-4)}</span><span className="mono">not before {localTime(Date.parse(p.not_before!) / 1000)}</span></li>); })}</ul>
        </Card>
      )}
      {list && list.some((p) => p.status === "paid") && (
        <Card><div className="eyebrow">Paid</div><ul className="mt-3 space-y-1">{list.filter((p) => p.status === "paid").slice(0, 50).map((p) => { const a = assetByAddress(p.asset); return <li key={p.id} className="flex flex-wrap justify-between gap-2 text-[13px]"><span className="mono">#{p.id} {fmtUnits(p.amount, a?.decimals ?? 18)} {a?.symbol}</span><TxLink h={p.tx_hash} /></li>; })}</ul></Card>
      )}
    </div>
  );
}
