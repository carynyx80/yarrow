import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { COMPANY_WALLET } from "@pkg/shared/src/params";
import { denomById } from "@pkg/shared/src/tokens";
import { generateStealth, parseMeta } from "@pkg/notes/src/stealth";
import { withdrawInput } from "@pkg/notes/src/witness";
import { toHex32 } from "@pkg/notes/src/field";
import { PageHeader, Card, Button, Field, Input, Step, Badge, ErrorState, LoadingRows, Addr, TxLink, Eyebrow } from "../components/ui";
import { NotesGate } from "../components/NotesGate";
import { useNotesLock } from "../components/Shell";
import { useApi, api } from "../lib/api";
import { useWallet } from "../lib/wallet";
import * as local from "../lib/vault";
import { buildTree, type DenomStat } from "../lib/cash";
import { prove } from "../lib/workers";
import { fmtUnits, parseUnits } from "../lib/format";
import { play, unlockAudio } from "../lib/audio";

type Job = { commitment: string; denomId: number; stage: "witness" | "proving" | "relay" | "confirm" | "done" | "error"; ms?: number; recipient?: string; txHash?: string | null; error?: string; t0?: number };

export default function CashSend() {
  useNotesLock();
  const w = useWallet();
  const d = useApi<DenomStat[]>("/v1/pool/denominations");
  const [symbol, setSymbol] = useState<"USDG" | "WETH">("USDG");
  const [amt, setAmt] = useState("");
  const [to, setTo] = useState("");
  const [step, setStep] = useState<"form" | "review" | "run" | "receipt">("form");
  const [jobs, setJobs] = useState<Job[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const notes = (local.current()?.notes ?? []).filter((n) => n.status === "unspent");

  type Plan = { picked: local.StoredNote[]; left: bigint; want: bigint } | { error: string } | null;
  const plan: Plan = useMemo((): Plan => {
    if (!d.data) return null;
    let want: bigint;
    try { want = parseUnits(amt || "0", symbol === "USDG" ? 6 : 18); } catch { return { error: "Enter a number." }; }
    if (want <= 0n) return null;
    const pool = [...notes].filter((n) => denomById(n.denomId)?.symbol === symbol).sort((a, b) => (denomById(b.denomId)!.amount > denomById(a.denomId)!.amount ? 1 : -1));
    const picked: typeof notes = []; let left = want;
    for (const n of pool) { const v = denomById(n.denomId)!.amount; if (v <= left) { picked.push(n); left -= v; } }
    return { picked, left, want };
  }, [amt, symbol, notes, d.data]);

  const recipientKind = /^0x[0-9a-fA-F]{40}$/.test(to) ? "address" : to.startsWith("st:") ? "stealth" : null;
  let recipientErr: string | null = null;
  if (to && !recipientKind) recipientErr = "Paste a stealth meta-address (st:…) or a 0x address.";
  if (recipientKind === "stealth") { try { parseMeta(to); } catch (e) { recipientErr = (e as Error).message; } }

  const run = async () => {
    if (!plan || !("picked" in plan)) return;
    unlockAudio(); setStep("run"); setErr(null);
    const list: Job[] = plan.picked.map((n) => ({ commitment: n.commitment, denomId: n.denomId, stage: "witness" }));
    setJobs(list);
    const upd = (i: number, p: Partial<Job>) => setJobs((js) => js.map((j, k) => (k === i ? { ...j, ...p } : j)));
    for (let i = 0; i < plan.picked.length; i++) {
      const sn = plan.picked[i];
      const stat = d.data!.find((x) => x.denomId === sn.denomId)!;
      try {
        const note = local.parse(sn.note);
        const fresh = await api<DenomStat[]>("/v1/pool/denominations");
        const root = fresh.find((x) => x.denomId === sn.denomId)!.lastRoot;
        const tree = await buildTree(sn.denomId, root);
        const path = tree.path(note.leafIndex);
        if (toHex32(tree.layers[0][note.leafIndex]) !== sn.commitment) throw new Error("This note's commitment is not at its recorded position in the tree.");
        play("step");
        let recipient = to.toLowerCase(), stealth: { ephemeralPubKey: string; viewTag: number } | undefined;
        if (recipientKind === "stealth") { const g = generateStealth(to); recipient = g.stealthAddress; stealth = { ephemeralPubKey: g.ephemeralPubKey, viewTag: g.viewTag }; }
        const fee = BigInt(stat.minimumFee);
        upd(i, { stage: "proving", recipient, t0: performance.now() });
        await local.mutate((x) => { const n = x.notes.find((y) => y.commitment === sn.commitment); if (n) n.status = "proving"; });
        const { proof, ms } = await prove(withdrawInput(note, path, recipient, COMPANY_WALLET, fee), () => {});
        upd(i, { stage: "relay", ms }); play("proved");
        const r = await api<{ payoutId: number | null }>("/v1/relay/withdraw", { method: "POST", json: { denomId: sn.denomId, proof, root: toHex32(path.root), nullifierHash: sn.nullifierHash, recipient, fee: fee.toString(), refund: "0", stealth } });
        await local.mutate((x) => { const n = x.notes.find((y) => y.commitment === sn.commitment); if (n) n.status = "spent"; });
        upd(i, { stage: "confirm" });
        let txHash: string | null = null;
        if (r.payoutId) { const s = await api<{ txHash?: string }>(`/v1/relay/jobs/${sn.nullifierHash}`); txHash = s.txHash ?? null; }
        upd(i, { stage: "done", txHash }); play("step");
      } catch (e) {
        const msg = (e as Error).message;
        await local.mutate((x) => { const n = x.notes.find((y) => y.commitment === sn.commitment); if (n && n.status === "proving") { n.status = "unspent"; n.error = msg; } });
        upd(i, { stage: "error", error: msg }); play("error"); setErr(msg);
        return;
      }
    }
    play("sweep"); setStep("receipt");
  };

  const stepState = (j: Job, s: Job["stage"]) => {
    const order: Job["stage"][] = ["witness", "proving", "relay", "confirm", "done"];
    if (j.stage === "error") return "todo";
    return order.indexOf(j.stage) > order.indexOf(s) ? "done" : j.stage === s ? "active" : "todo";
  };

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader eyebrow="Private Cash" title="Private Send">Your proof is built on this device. The server checks it without learning which deposit you are spending.</PageHeader>
      <NotesGate>
        {d.loading ? <LoadingRows /> : d.error ? <ErrorState error={d.error} retry={d.reload} /> : step === "form" || step === "review" ? (
          <Card>
            <div className="space-y-5">
              <div className="flex gap-2">{(["USDG", "WETH"] as const).map((s) => <button key={s} onClick={() => setSymbol(s)} className={`h-11 rounded-[10px] border px-4 font-semibold ${symbol === s ? "border-accent text-accent" : "border-line text-muted"}`}>{s}</button>)}</div>
              <Field label="Amount"><Input inputMode="decimal" className="mono !h-14 !text-[22px]" value={amt} onChange={(e) => { setAmt(e.target.value); setStep("form"); }} placeholder="0" /></Field>
              {plan && "picked" in plan && (
                <div>
                  <div className="flex flex-wrap gap-2">{plan.picked.map((n) => <Badge key={n.commitment} tone="accent">{denomById(n.denomId)!.label}</Badge>)}</div>
                  {plan.left > 0n && (
                    <p className="mt-3 text-warn">Your notes cover {fmtUnits(plan.want - plan.left, symbol === "USDG" ? 6 : 18)} of that. Sends combine fixed sizes; <Link to="/cash/deposit" className="underline">deposit</Link> more, or send {fmtUnits(plan.want - plan.left, symbol === "USDG" ? 6 : 18)}.</p>
                  )}
                  <p className="mono-s mt-2 text-faint">{plan.picked.length} withdrawal{plan.picked.length === 1 ? "" : "s"}</p>
                </div>
              )}
              {plan && "error" in plan && <p className="text-danger">{plan.error}</p>}
              <Field label="Recipient" hint="A stealth meta-address keeps the payment unlinkable to their main address. A plain address is paid directly." error={recipientErr}>
                <Input className="mono" value={to} onChange={(e) => setTo(e.target.value.trim())} placeholder="st:… or 0x…" />
              </Field>
              {w.address && <button className="label text-accent underline" onClick={() => setTo(w.address!)}>Withdraw to my own address</button>}
              {step === "form" ? (
                <Button size="lg" disabled={!plan || !("picked" in plan) || !plan.picked.length || plan.left > 0n || !recipientKind || !!recipientErr} onClick={() => setStep("review")}>Review</Button>
              ) : plan && "picked" in plan && (
                <div className="rounded-[14px] border border-line p-4">
                  <Eyebrow>Review</Eyebrow>
                  <table className="mt-3 w-full"><tbody>
                    {plan.picked.map((n) => { const s = d.data!.find((x) => x.denomId === n.denomId)!; return (
                      <tr key={n.commitment} className="border-t border-line first:border-0"><td className="py-2 mono">{s.label} {s.symbol}</td><td className="py-2 text-right mono text-muted">fee {fmtUnits(s.minimumFee, symbol === "USDG" ? 6 : 18)}</td><td className="py-2 text-right mono">receives {fmtUnits(BigInt(s.amount) - BigInt(s.minimumFee), symbol === "USDG" ? 6 : 18)}</td><td className="py-2 pl-3 text-right mono-s text-faint">set {s.anonymitySet}</td></tr>); })}
                  </tbody></table>
                  <p className="mt-3 text-[13px] text-faint">Fees (0.25%) stay with the operator, who pays the gas for the payout. Small anonymity sets give weak privacy; waiting between deposit and send helps.</p>
                  <div className="mt-4 flex gap-2"><Button variant="ghost" onClick={() => setStep("form")}>Edit</Button><Button size="lg" onClick={run}>Prove and send</Button></div>
                </div>
              )}
            </div>
          </Card>
        ) : (
          <div className="space-y-4">
            {jobs.map((j, i) => { const s = denomById(j.denomId)!; return (
              <Card key={j.commitment}>
                <div className="mb-4 flex items-center justify-between"><span className="mono">{s.label} {s.symbol}</span><span className="mono-s text-faint">{i + 1} / {jobs.length}</span></div>
                <ol aria-live="polite">
                  <Step state={stepState(j, "witness")} title="Witness">Rebuilding the Merkle tree locally and checking its root.</Step>
                  <Step state={stepState(j, "proving")} title="Proving">{j.stage === "proving" ? <Elapsed t0={j.t0!} /> : j.ms ? <span className="mono">{(j.ms / 1000).toFixed(2)} s</span> : "Groth16 in a background worker."}</Step>
                  <Step state={stepState(j, "relay")} title="Relayer">Proof verified, nullifier recorded, payout queued.</Step>
                  <Step state={stepState(j, "confirm")} title={recipientKind === "stealth" ? "Stealth delivery" : "Payout"}>
                    {j.stage === "done" && (recipientKind === "stealth" ? <>Announced to a one-time address <Addr a={j.recipient} link={false} />. The recipient finds it by scanning.</> : j.txHash ? <TxLink h={j.txHash} /> : <>Queued from the company wallet to <Addr a={j.recipient} />.</>)}
                  </Step>
                </ol>
                {j.error && <p className="mt-3 text-danger" role="alert">{j.error} Your note is still unspent.</p>}
              </Card>); })}
            {err && <Button variant="ghost" onClick={() => setStep("form")}>Back</Button>}
            {step === "receipt" && (
              <Card className="border-safe/40">
                <div className="display-m text-safe">Sent</div>
                <p className="mt-2 text-muted">{jobs.length} note{jobs.length === 1 ? "" : "s"} withdrawn {recipientKind === "stealth" ? "to fresh stealth addresses" : <>to <Addr a={to} /></>}. No secrets are in this receipt.</p>
                <div className="mt-4 flex gap-2"><Button variant="ghost" onClick={() => navigator.clipboard.writeText(`Sent ${jobs.map((j) => denomById(j.denomId)!.label).join(" + ")} ${symbol} privately.`)}>Copy receipt</Button><Link to="/cash"><Button>Done</Button></Link></div>
              </Card>
            )}
          </div>
        )}
      </NotesGate>
    </div>
  );
}

function Elapsed({ t0 }: { t0: number }) {
  const [n, setN] = useState(0);
  useEffect(() => { const i = setInterval(() => setN(performance.now() - t0), 100); return () => clearInterval(i); }, [t0]);
  return <span className="mono">{(n / 1000).toFixed(1)} s</span>;
}
