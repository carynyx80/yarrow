import { useState } from "react";
import { Link } from "react-router-dom";
import { brand } from "@pkg/shared/src/brand";
import { copy } from "@pkg/shared/src/copy";
import { COMPANY_WALLET } from "@pkg/shared/src/params";
import { assetBySymbol } from "@pkg/shared/src/tokens";
import { newNote, commitmentHex } from "@pkg/notes/src/note";
import { PageHeader, Card, Button, Step, Badge, LoadingRows, ErrorState, Copy, useToast } from "../components/ui";
import { NotesGate } from "../components/NotesGate";
import { useApi, api } from "../lib/api";
import { useWallet, waitForTx, balanceOf } from "../lib/wallet";
import * as local from "../lib/vault";
import { fmtUnits } from "../lib/format";
import { download } from "../lib/safeOps";
import { play } from "../lib/audio";
import type { DenomStat } from "../lib/cash";

export default function CashDeposit() {
  const d = useApi<DenomStat[]>("/v1/pool/denominations");
  const w = useWallet();
  const toast = useToast();
  const [sel, setSel] = useState<DenomStat | null>(null);
  const [phase, setPhase] = useState<"pick" | "send" | "confirm" | "register" | "done">("pick");
  const [noteStr, setNoteStr] = useState<string | null>(null);
  const [tx, setTx] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const go = async () => {
    if (!sel) return;
    setErr(null);
    try {
      if (!w.address) await w.connect();
      const asset = assetBySymbol(sel.symbol)!.address;
      const bal = await balanceOf(asset, w.address ?? (await w.connect()));
      if (bal < BigInt(sel.amount)) throw new Error(`Your wallet holds ${fmtUnits(bal, sel.symbol === "USDG" ? 6 : 18)} ${sel.symbol}; this deposit needs ${sel.label}.`);
      const note = newNote(4663, COMPANY_WALLET, sel.denomId);
      const stored = local.toStored(note, "pending_deposit");
      await local.mutate((x) => { x.notes.push(stored); }); // saved before any funds move
      setNoteStr(stored.note);
      setPhase("send");
      const h = await w.sendTagged(asset, BigInt(sel.amount), "pool", commitmentHex(note));
      setTx(h);
      await local.mutate((x) => { const n = x.notes.find((y) => y.commitment === stored.commitment); if (n) n.txHash = h; });
      setPhase("confirm");
      await waitForTx(h);
      setPhase("register");
      let r: { leafIndex: number } | null = null;
      for (let i = 0; i < 5 && !r; i++) {
        try { r = await api("/v1/pool/deposit", { method: "POST", json: { denomId: sel.denomId, commitment: stored.commitment, txHash: h } }); }
        catch (e: any) { if (e.code !== "TX_NOT_FOUND" && e.code !== "TX_UNCONFIRMED") throw e; await new Promise((res) => setTimeout(res, 3000)); }
      }
      if (!r) throw new Error("The server has not seen the transaction yet. Your note is saved; open Notes later to finish registering it.");
      note.leafIndex = r.leafIndex;
      const fin = local.toStored(note, "unspent");
      await local.mutate((x) => { const n = x.notes.find((y) => y.commitment === stored.commitment); if (n) { n.note = fin.note; n.status = "unspent"; } });
      setNoteStr(fin.note); setPhase("done"); play("lock");
      toast({ text: `Deposited ${sel.label} ${sel.symbol} privately.`, tone: "safe", tx: h });
    } catch (e) {
      setErr((e as Error).message); play("error");
      if (phase === "pick" || phase === "send") setPhase("pick");
    }
  };

  return (
    <div>
      <PageHeader eyebrow="Private Cash" title="Deposit">Pick a size. Each size is its own pool; your privacy grows with the number of deposits of the same size.</PageHeader>
      <NotesGate>
        {d.loading ? <LoadingRows /> : d.error ? <ErrorState error={d.error} retry={d.reload} /> : phase === "pick" ? (
          <div className="space-y-6">
            {(["USDG", "WETH"] as const).map((s) => (
              <div key={s}>
                <div className="eyebrow mb-3">{s}</div>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                  {d.data!.filter((x) => x.symbol === s).map((x) => (
                    <button key={x.denomId} disabled={x.depositsPaused} onClick={() => setSel(x)} aria-pressed={sel?.denomId === x.denomId}
                      className={`stone stone-lift flex h-28 flex-col justify-between p-4 text-left disabled:opacity-40 ${sel?.denomId === x.denomId ? "!border-accent" : ""}`}>
                      <span className="num-hero !text-[26px] !leading-[30px]">{x.label}</span>
                      <span className="flex items-center gap-2"><span className="mono-s text-muted">{x.anonymitySet} in pool</span>{x.depositsPaused && <Badge tone="warn">paused</Badge>}</span>
                    </button>))}
                </div>
              </div>
            ))}
            {sel && (
              <Card>
                <p className="text-muted">Your wallet sends exactly <span className="mono text-ink">{sel.label} {sel.symbol}</span> to the company wallet with your note's commitment in the transaction data. The deposit itself is public; what stays private is which later withdrawal it funds.</p>
                {err && <p className="mt-3 text-danger" role="alert">{err}</p>}
                <Button className="mt-4" size="lg" onClick={go}>{w.address ? `Deposit ${sel.label} ${sel.symbol}` : "Connect and deposit"}</Button>
              </Card>
            )}
          </div>
        ) : (
          <Card className="mx-auto max-w-2xl">
            <ol>
              <Step state={phase === "send" ? "active" : "done"} title="Confirm in your wallet" />
              <Step state={phase === "confirm" ? "active" : ["register", "done"].includes(phase) ? "done" : "todo"} title="Waiting for the chain">{tx && <span className="mono-s">{tx}</span>}</Step>
              <Step state={phase === "register" ? "active" : phase === "done" ? "done" : "todo"} title="Adding your commitment to the pool" />
            </ol>
            {err && <p className="mt-4 text-danger" role="alert">{err}</p>}
            {noteStr && (
              <div className="mt-6 rounded-[14px] border border-accent/40 p-4">
                <div className="eyebrow">Your note</div>
                <p className="mono-s mt-2 break-all">{noteStr}</p>
                <div className="mt-3 flex flex-wrap gap-2"><Copy text={noteStr} label="Copy note" /><Button size="sm" variant="ghost" onClick={() => download(`${brand.slug}-note-${Date.now()}.txt`, noteStr)}>Download</Button></div>
                <p className="mt-3 text-[13px] text-warn">{copy.noteBearer}</p>
              </div>
            )}
            {phase === "done" && (
              <div className="mt-6 space-y-3">
                <label className="flex items-center gap-3"><input type="checkbox" className="h-5 w-5 accent-[var(--accent)]" checked={saved} onChange={(e) => setSaved(e.target.checked)} /> I saved my note</label>
                <div className="flex gap-2"><Link to="/cash/notes"><Button variant="ghost" disabled={!saved}>Back up all notes</Button></Link><Link to="/cash"><Button disabled={!saved}>Done</Button></Link></div>
              </div>
            )}
          </Card>
        )}
      </NotesGate>
    </div>
  );
}
