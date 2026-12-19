// /pay/:id: pay a Yarrow payment link to a one-time stealth address derived from the receiver's meta-address.
import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { brand } from "@pkg/shared/src/brand";
import { copy } from "@pkg/shared/src/copy";
import { COMPANY_WALLET } from "@pkg/shared/src/params";
import { assetBySymbol, denomById } from "@pkg/shared/src/tokens";
import type { PayLinkPublic } from "@pkg/shared/src/cash_v2";
import { newNote, commitmentHex } from "@pkg/notes/src/note";
import { Card, Eyebrow, Button, Badge, Step, LoadingRows, ErrorState, Copy } from "../components/ui";
import { NotesGate } from "../components/NotesGate";
import { useNotesLock } from "../components/Shell";
import { withdrawNote, JobCard, type Job } from "../components/CashWithdraw";
import { useApi, api } from "../lib/api";
import { useWallet, waitForTx, balanceOf } from "../lib/wallet";
import * as local from "../lib/vault";
import type { DenomStat } from "../lib/cash";
import { fmtUnits, localTime } from "../lib/format";
import { play, unlockAudio } from "../lib/audio";

type Method = "notes" | "deposit";
type DepPhase = "send" | "confirm" | "register" | "done";

export default function PayLink() {
  const { id = "" } = useParams();
  useNotesLock();
  const w = useWallet();
  const link = useApi<PayLinkPublic>(`/v1/paylinks/${encodeURIComponent(id)}`);
  const stats = useApi<DenomStat[]>("/v1/pool/denominations");
  const [method, setMethod] = useState<Method>("notes");
  const [pick, setPick] = useState<number>(0);
  const [phase, setPhase] = useState<"choose" | "run" | "paid">("choose");
  const [dep, setDep] = useState<{ phase: DepPhase; tx?: string; note?: string } | null>(null);
  const [job, setJob] = useState<Job | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const l = link.data;
  const denomId = l?.denomId ?? pick;
  const d = denomId ? denomById(denomId) : null;
  const stat = stats.data?.find((x) => x.denomId === denomId);
  const dec = d?.symbol === "USDG" ? 6 : 18;
  const unspent = (local.current()?.notes ?? []).filter((n) => n.status === "unspent");
  const myNote = unspent.find((n) => n.denomId === denomId);
  const sizes = useMemo(() => stats.data ?? [], [stats.data]);
  useEffect(() => { if (l && !l.denomId && !pick && unspent.length) setPick(unspent[0].denomId); }, [l, pick, unspent.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const payFromNote = async (sn: local.StoredNote) => {
    setJob({ commitment: sn.commitment, denomId: sn.denomId, stage: "witness" });
    await withdrawNote(sn, { to: l!.meta!, payLinkId: l!.id, onStage: (p) => setJob((j) => (j ? { ...j, ...p } : j)) });
    play("sweep"); setPhase("paid"); link.reload();
  };

  const payNotes = async () => {
    if (!myNote) return;
    unlockAudio(); setErr(null); setPhase("run");
    try { await payFromNote(myNote); } catch (e) { setErr((e as Error).message); }
  };

  const depositAndPay = async () => {
    if (!d || !stat) return;
    unlockAudio(); setErr(null);
    let started = false;
    try {
      const addr = w.address ?? (await w.connect());
      const asset = assetBySymbol(d.symbol)!.address;
      const bal = await balanceOf(asset, addr);
      if (bal < d.amount) throw new Error(`Your wallet holds ${fmtUnits(bal, dec)} ${d.symbol}; this payment needs ${d.label}.`);
      setPhase("run");
      const note = newNote(4663, COMPANY_WALLET, d.id);
      const stored = local.toStored(note, "pending_deposit");
      await local.mutate((x) => { x.notes.push(stored); }); // saved before any funds move
      setDep({ phase: "send", note: stored.note }); started = true;
      const h = await w.sendTagged(asset, d.amount, "pool", commitmentHex(note));
      await local.mutate((x) => { const n = x.notes.find((y) => y.commitment === stored.commitment); if (n) n.txHash = h; });
      setDep((s) => ({ ...s!, phase: "confirm", tx: h }));
      await waitForTx(h);
      setDep((s) => ({ ...s!, phase: "register" }));
      let r: { leafIndex: number } | null = null;
      for (let i = 0; i < 5 && !r; i++) {
        try { r = await api("/v1/pool/deposit", { method: "POST", json: { denomId: d.id, commitment: stored.commitment, txHash: h } }); }
        catch (e: any) { if (e.code !== "TX_NOT_FOUND" && e.code !== "TX_UNCONFIRMED") throw e; await new Promise((res) => setTimeout(res, 3000)); }
      }
      if (!r) throw new Error("The server has not seen the deposit yet. Your note is saved; finish registering it in Notes, then pay from your notes.");
      note.leafIndex = r.leafIndex;
      const fin = local.toStored(note, "unspent");
      await local.mutate((x) => { const n = x.notes.find((y) => y.commitment === stored.commitment); if (n) { n.note = fin.note; n.status = "unspent"; } });
      setDep((s) => ({ ...s!, phase: "done", note: fin.note }));
      const sn = local.current()!.notes.find((y) => y.commitment === stored.commitment)!;
      await payFromNote(sn);
    } catch (e) { setErr((e as Error).message); play("error"); if (!started) setPhase("choose"); }
  };

  if (link.loading || stats.loading) return <div className="mx-auto max-w-xl"><LoadingRows /></div>;
  if (link.error) return (
    <div className="mx-auto max-w-xl"><Card><Eyebrow>Payment link</Eyebrow><h1 className="display-m mt-2">{link.error.code === "NOT_FOUND" ? "This link does not exist." : "Couldn't load this link."}</h1>
      <div className="mt-4"><ErrorState error={link.error} retry={link.reload} /></div></Card></div>);
  if (!l) return null;

  const closed = l.status !== "active" && phase !== "paid";
  return (
    <div className="mx-auto max-w-xl space-y-6">
      <header className="text-center">
        <Eyebrow>Payment request</Eyebrow>
        <h1 className="display-l mt-2 break-words">{l.label || "Pay privately"}</h1>
        {l.denomId ? <div className="num-hero mt-4">{denomById(l.denomId)!.label} <span className="text-muted">{denomById(l.denomId)!.symbol}</span></div> : <p className="mt-3 text-muted">The receiver didn't set an amount. Choose a pool size below.</p>}
        <p className="mt-3 flex items-center justify-center gap-2 text-[13px] text-faint"><span className="h-1.5 w-1.5 rounded-full bg-safe" />Paid privately through {brand.name}</p>
      </header>

      {closed ? (
        <Card className="text-center">
          <Badge tone={l.status === "paid" ? "safe" : "neutral"}>{l.status}</Badge>
          <p className="mt-3 text-muted">{l.status === "paid" ? "This link has been paid. Nothing more is needed." : l.status === "expired" ? "This link has expired. Ask the receiver for a new one." : "The receiver revoked this link."}</p>
        </Card>
      ) : phase === "paid" ? (
        <Card className="border-safe/40 text-center">
          <div className="display-m text-safe">Paid</div>
          <p className="mt-2 text-muted">{d && stat ? <>The receiver gets <span className="mono text-ink">{fmtUnits(BigInt(stat.amount) - BigInt(stat.minimumFee), dec)} {d.symbol}</span> after the 0.25% fee, at a one-time address only they can recognise.</> : "Delivered to a one-time address only the receiver can recognise."} No secrets are in this receipt.</p>
          <div className="mt-4 flex justify-center gap-2"><Link to="/cash"><Button variant="ghost">Private Cash</Button></Link></div>
        </Card>
      ) : (
        <NotesGate>
          {phase === "choose" ? (
            <Card>
              {!l.denomId && (
                <div className="mb-5">
                  <div className="label mb-2">Amount</div>
                  <div className="flex flex-wrap gap-2">{sizes.map((x) => <button key={x.denomId} aria-pressed={pick === x.denomId} onClick={() => setPick(x.denomId)} className={`h-10 rounded-[10px] border px-3 mono text-[13px] ${pick === x.denomId ? "border-accent text-accent" : "border-line text-muted"}`}>{x.label} {x.symbol}</button>)}</div>
                </div>
              )}
              <div role="radiogroup" aria-label="How to pay" className="space-y-3">
                <MethodOption on={method === "notes"} pick={() => setMethod("notes")} title="From your private notes" badge="Recommended">
                  Spends a note you already hold. Nothing on chain ties it to your deposit, and the receiver's address stays hidden.
                </MethodOption>
                <MethodOption on={method === "deposit"} pick={() => setMethod("deposit")} title="Deposit and pay">
                  Your wallet deposits {d ? `${d.label} ${d.symbol}` : "the amount"}, then this page pays it straight out.
                </MethodOption>
              </div>
              {method === "deposit" && <p className="mt-4 rounded-[10px] border border-warn/40 p-3 text-[13px] text-warn">Paying right after depositing links the timing. It still hides the receiver's address, but anyone watching can guess this payment came from your wallet. Paying from notes you deposited earlier is more private.</p>}
              {d && stat && <p className="mono-s mt-4 text-faint">Receiver gets {fmtUnits(BigInt(stat.amount) - BigInt(stat.minimumFee), dec)} {d.symbol} after the 0.25% fee · pool size {stat.anonymitySet}</p>}
              {err && <p className="mt-3 text-danger" role="alert">{err}</p>}
              <div className="mt-5">
                {!d ? <Button size="lg" disabled>Choose an amount</Button>
                  : method === "notes" ? (myNote ? <Button size="lg" onClick={payNotes}>Prove and pay {d.label} {d.symbol}</Button>
                    : <div className="space-y-2"><Button size="lg" disabled>No {d.label} {d.symbol} note on this device</Button><p className="text-[13px] text-faint">Deposit one now and pay later, or use Deposit and pay.</p></div>)
                  : <Button size="lg" onClick={depositAndPay}>{w.address ? `Deposit and pay ${d.label} ${d.symbol}` : "Connect and pay"}</Button>}
              </div>
            </Card>
          ) : (
            <div className="space-y-4">
              {dep && (
                <Card>
                  <ol>
                    <Step state={dep.phase === "send" ? "active" : "done"} title="Confirm the deposit in your wallet" />
                    <Step state={dep.phase === "confirm" ? "active" : ["register", "done"].includes(dep.phase) ? "done" : "todo"} title="Waiting for the chain">{dep.tx && <span className="mono-s break-all">{dep.tx}</span>}</Step>
                    <Step state={dep.phase === "register" ? "active" : dep.phase === "done" ? "done" : "todo"} title="Adding your commitment to the pool" />
                  </ol>
                  {dep.note && err && (
                    <div className="mt-4 rounded-[14px] border border-accent/40 p-4">
                      <div className="eyebrow">Your note</div>
                      <p className="mono-s mt-2 break-all">{dep.note}</p>
                      <div className="mt-3"><Copy text={dep.note} label="Copy note" /></div>
                      <p className="mt-3 text-[13px] text-warn">{copy.noteBearer}</p>
                    </div>
                  )}
                </Card>
              )}
              {job && <JobCard j={job} i={0} n={1} />}
              {err && <div className="flex gap-2"><Button variant="ghost" onClick={() => { setPhase("choose"); setJob(null); setDep(null); setErr(null); }}>Back</Button></div>}
            </div>
          )}
        </NotesGate>
      )}
      {l.expiresAt && l.status === "active" && phase !== "paid" && <p className="text-center mono-s text-faint">Link expires {localTime(Date.parse(l.expiresAt) / 1000)}</p>}
    </div>
  );
}

function MethodOption({ on, pick, title, badge, children }: { on: boolean; pick: () => void; title: string; badge?: string; children: React.ReactNode }) {
  return (
    <button role="radio" aria-checked={on} onClick={pick} className={`flex w-full gap-3 rounded-[14px] border p-4 text-left transition ${on ? "border-accent bg-accent/5" : "border-line hover:border-line-strong"}`}>
      <span className={`mt-1 grid h-4 w-4 shrink-0 place-items-center rounded-full border ${on ? "border-accent" : "border-line-strong"}`}>{on && <span className="h-2 w-2 rounded-full bg-accent" />}</span>
      <span><span className="flex flex-wrap items-center gap-2 font-semibold">{title}{badge && <Badge tone="accent">{badge}</Badge>}</span><span className="mt-1 block text-[14px] text-muted">{children}</span></span>
    </button>
  );
}
