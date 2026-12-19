import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { denomById, decompose } from "@pkg/shared/src/tokens";
import { SCHEDULE_WINDOWS } from "@pkg/shared/src/cash_v2";
import { parseMeta } from "@pkg/notes/src/stealth";
import { PageHeader, Card, Button, Field, Input, Textarea, Badge, ErrorState, LoadingRows, Addr, Eyebrow } from "../components/ui";
import { NotesGate } from "../components/NotesGate";
import { useNotesLock } from "../components/Shell";
import { withdrawNote, pickNotes, JobCard, type Job } from "../components/CashWithdraw";
import { ScheduleStatus, randomDelays, recordScheduled, fmtDelay } from "../components/CashSchedule";
import { useApi } from "../lib/api";
import { useWallet } from "../lib/wallet";
import * as local from "../lib/vault";
import type { DenomStat } from "../lib/cash";
import { fmtUnits, parseUnits, localTime } from "../lib/format";
import { play, unlockAudio } from "../lib/audio";

const isAddr = (s: string) => /^0x[0-9a-fA-F]{40}$/.test(s);

export default function CashSend() {
  useNotesLock();
  const w = useWallet();
  const d = useApi<DenomStat[]>("/v1/pool/denominations");
  const [symbol, setSymbol] = useState<"USDG" | "WETH">("USDG");
  const [mode, setMode] = useState<"now" | "schedule">("now");
  const [amt, setAmt] = useState("");
  const [to, setTo] = useState("");
  const [win, setWin] = useState("1-24");
  const [delays, setDelays] = useState<number[]>([]);
  const [step, setStep] = useState<"form" | "review" | "run" | "receipt">("form");
  const [jobs, setJobs] = useState<Job[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const notes = (local.current()?.notes ?? []).filter((n) => n.status === "unspent");
  const dec = symbol === "USDG" ? 6 : 18;

  type Plan = { picked: local.StoredNote[]; left: bigint; want: bigint } | { error: string } | null;
  const plan: Plan = useMemo((): Plan => {
    if (!d.data) return null;
    let want: bigint;
    try { want = parseUnits(amt || "0", dec); } catch { return { error: "Enter a number." }; }
    if (want <= 0n) return null;
    return { ...pickNotes(notes, symbol, want), want };
  }, [amt, symbol, notes, d.data, dec]);
  const picked = plan && "picked" in plan ? plan.picked : [];

  // Recipients: "now" takes one stealth meta-address or address; "schedule" takes one address, or one per part.
  const lines = to.split(/[\s,]+/).filter(Boolean);
  const recipientKind = mode === "schedule" ? (lines.length && lines.every(isAddr) ? "address" : null) : isAddr(to) ? "address" : to.startsWith("st:") ? "stealth" : null;
  let recipientErr: string | null = null;
  if (mode === "now") {
    if (to && !recipientKind) recipientErr = "Paste a stealth meta-address (st:…) or a 0x address.";
    if (recipientKind === "stealth") { try { parseMeta(to); } catch (e) { recipientErr = (e as Error).message; } }
  } else if (to) {
    if (!lines.every(isAddr)) recipientErr = "Scheduled payouts go to plain 0x addresses, one per line.";
    else if (lines.length > 1 && picked.length && lines.length !== picked.length) recipientErr = `Give one address, or exactly ${picked.length} (one per part).`;
  }
  const recipientFor = (i: number) => (mode === "schedule" ? (lines.length > 1 ? lines[i] : lines[0]) : to).toLowerCase();

  const review = () => { if (mode === "schedule") setDelays(randomDelays(picked.length, win)); setStep("review"); };

  const run = async () => {
    if (!picked.length) return;
    unlockAudio(); setStep("run"); setErr(null);
    setJobs(picked.map((n) => ({ commitment: n.commitment, denomId: n.denomId, stage: "witness" })));
    const batch = crypto.randomUUID();
    for (let i = 0; i < picked.length; i++) {
      const sn = picked[i], recipient = recipientFor(i), delaySeconds = mode === "schedule" ? delays[i] : 0;
      try {
        const r = await withdrawNote(sn, { to: recipient, delaySeconds, onStage: (p) => setJobs((js) => js.map((j, k) => (k === i ? { ...j, ...p } : j))) });
        if (r.notBefore) await recordScheduled({ batch, nullifierHash: sn.nullifierHash, denomId: sn.denomId, recipient, delaySeconds, notBefore: r.notBefore, createdAt: Date.now() });
      } catch (e) { setErr((e as Error).message); return; }
    }
    play("sweep"); setStep("receipt");
  };

  const ready = picked.length > 0 && plan && "left" in plan && plan.left === 0n && !!recipientKind && !recipientErr;
  const shortfall = plan && "left" in plan && plan.left > 0n ? decompose(symbol, plan.left) : null;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader eyebrow="Private Cash" title="Private Send">Your proof is built on this device. The server checks it without learning which deposit you are spending.</PageHeader>
      <NotesGate>
        {d.loading ? <LoadingRows /> : d.error ? <ErrorState error={d.error} retry={d.reload} /> : step === "form" || step === "review" ? (
          <Card>
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex gap-2">{(["USDG", "WETH"] as const).map((s) => <button key={s} onClick={() => { setSymbol(s); setStep("form"); }} className={`h-11 rounded-[10px] border px-4 font-semibold ${symbol === s ? "border-accent text-accent" : "border-line text-muted"}`}>{s}</button>)}</div>
                <div role="radiogroup" aria-label="Timing" className="flex rounded-[10px] border border-line p-1">
                  {([["now", "Send now"], ["schedule", "Split & schedule"]] as const).map(([k, l]) => (
                    <button key={k} role="radio" aria-checked={mode === k} onClick={() => { setMode(k); setStep("form"); }} className={`h-9 rounded-[8px] px-3 text-[13px] font-semibold ${mode === k ? "bg-raised text-ink" : "text-muted"}`}>{l}</button>))}
                </div>
              </div>
              <Field label="Amount"><Input inputMode="decimal" className="mono !h-14 !text-[22px]" value={amt} onChange={(e) => { setAmt(e.target.value); setStep("form"); }} placeholder="0" /></Field>
              {plan && "picked" in plan && (
                <div>
                  <div className="flex flex-wrap gap-2">{plan.picked.map((n) => <Badge key={n.commitment} tone="accent">{denomById(n.denomId)!.label}</Badge>)}</div>
                  {shortfall && (
                    <p className="mt-3 text-warn">Your notes cover {fmtUnits(plan.want - plan.left, dec)} of that. Sends combine fixed sizes; <Link to="/cash/deposit" className="underline">deposit</Link> {shortfall.parts.map((p) => p.label).join(" + ") || "more"}{shortfall.remainder > 0n ? " (amounts below the smallest size can't be sent)" : ""}, or send {fmtUnits(plan.want - plan.left, dec)}.</p>
                  )}
                  <p className="mono-s mt-2 text-faint">{plan.picked.length} {mode === "schedule" ? "part" : "withdrawal"}{plan.picked.length === 1 ? "" : "s"}</p>
                </div>
              )}
              {plan && "error" in plan && <p className="text-danger">{plan.error}</p>}

              {mode === "now" ? (
                <Field label="Recipient" hint="A stealth meta-address keeps the payment unlinkable to their main address. A plain address is paid directly." error={recipientErr}>
                  <Input className="mono" value={to} onChange={(e) => { setTo(e.target.value.trim()); setStep("form"); }} placeholder="st:… or 0x…" />
                </Field>
              ) : (
                <>
                  <Field label="Recipient addresses" hint={picked.length > 1 ? `One address for every part, or ${picked.length} addresses, one per line.` : "A plain 0x address."} error={recipientErr}>
                    <Textarea rows={Math.min(Math.max(picked.length, 2), 6)} className="mono" value={to} onChange={(e) => { setTo(e.target.value); setStep("form"); }} placeholder="0x…" />
                  </Field>
                  <div>
                    <div className="label mb-2">Send each part within</div>
                    <div className="flex flex-wrap gap-2">{SCHEDULE_WINDOWS.map((x) => <button key={x.id} aria-pressed={win === x.id} onClick={() => { setWin(x.id); setStep("form"); }} className={`h-10 rounded-[10px] border px-3 mono text-[13px] ${win === x.id ? "border-accent text-accent" : "border-line text-muted"}`}>{x.label}</button>)}</div>
                    <p className="mt-3 text-[13px] text-faint">Each part gets its own random delay, picked on this device. Splitting and delaying make it harder to match a withdrawal to your deposit by amount and timing. It does not help if every part goes to one public address that is already linked to you.</p>
                  </div>
                </>
              )}
              {mode === "now" && w.address && <button className="label text-accent underline" onClick={() => setTo(w.address!)}>Withdraw to my own address</button>}

              {step === "form" ? (
                <Button size="lg" disabled={!ready} onClick={review}>{mode === "schedule" ? "Preview schedule" : "Review"}</Button>
              ) : (
                <div className="rounded-[14px] border border-line p-4">
                  <Eyebrow>{mode === "schedule" ? "Schedule" : "Review"}</Eyebrow>
                  {mode === "schedule" ? (
                    <ul className="mt-3">{picked.map((n, i) => { const s = denomById(n.denomId)!; return (
                      <li key={n.commitment} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-line py-2 first:border-0">
                        <span className="flex items-center gap-2"><span className="mono whitespace-nowrap">{s.label} {s.symbol}</span><span className="text-faint">→</span><Addr a={recipientFor(i)} link={false} /></span>
                        <span className="mono-s whitespace-nowrap text-right">+{fmtDelay(delays[i] ?? 0)} <span className="text-faint">≈ {localTime(Math.floor(Date.now() / 1000) + (delays[i] ?? 0))}</span></span>
                      </li>); })}</ul>
                  ) : (
                    <div className="mt-3 overflow-x-auto"><table className="w-full"><tbody>
                      {picked.map((n) => { const s = d.data!.find((x) => x.denomId === n.denomId)!; return (
                        <tr key={n.commitment} className="border-t border-line first:border-0"><td className="py-2 mono">{s.label} {s.symbol}</td><td className="py-2 text-right mono text-muted">fee {fmtUnits(s.minimumFee, dec)}</td><td className="py-2 text-right mono">receives {fmtUnits(BigInt(s.amount) - BigInt(s.minimumFee), dec)}</td><td className="py-2 pl-3 text-right mono-s text-faint">set {s.anonymitySet}</td></tr>); })}
                    </tbody></table></div>
                  )}
                  {mode === "schedule" ? (
                    <p className="mt-3 text-[13px] text-faint">Proofs are built now and every note is spent when you confirm. The server holds each payout until its time; the operator cannot pay it earlier. Fees (0.25% per part) are taken now. Keep this browser's notes backed up so you can see the schedule later.</p>
                  ) : (
                    <p className="mt-3 text-[13px] text-faint">Fees (0.25%) stay with the operator, who pays the gas for the payout. Small anonymity sets give weak privacy; waiting between deposit and send helps.</p>
                  )}
                  <div className="mt-4 flex flex-wrap gap-2">
                    <Button variant="ghost" onClick={() => setStep("form")}>Edit</Button>
                    {mode === "schedule" && <Button variant="ghost" onClick={() => setDelays(randomDelays(picked.length, win))}>Reshuffle times</Button>}
                    <Button size="lg" onClick={run}>{mode === "schedule" ? "Prove and schedule" : "Prove and send"}</Button>
                  </div>
                </div>
              )}
            </div>
          </Card>
        ) : (
          <div className="space-y-4">
            {jobs.map((j, i) => <JobCard key={j.commitment} j={j} i={i} n={jobs.length} />)}
            {err && <Button variant="ghost" onClick={() => setStep("form")}>Back</Button>}
            {step === "receipt" && (
              <Card className="border-safe/40">
                <div className="display-m text-safe">{mode === "schedule" ? "Scheduled" : "Sent"}</div>
                <p className="mt-2 text-muted">{jobs.length} note{jobs.length === 1 ? "" : "s"} {mode === "schedule" ? "spent; each payout is held until its time below." : <>withdrawn {recipientKind === "stealth" ? "to fresh stealth addresses" : <>to <Addr a={to} /></>}.</>} No secrets are in this receipt.</p>
                <div className="mt-4 flex gap-2"><Button variant="ghost" onClick={() => navigator.clipboard.writeText(`${mode === "schedule" ? "Scheduled" : "Sent"} ${jobs.map((j) => denomById(j.denomId)!.label).join(" + ")} ${symbol} privately.`)}>Copy receipt</Button><Link to="/cash"><Button>Done</Button></Link></div>
              </Card>
            )}
          </div>
        )}
        <ScheduleStatus />
      </NotesGate>
    </div>
  );
}
