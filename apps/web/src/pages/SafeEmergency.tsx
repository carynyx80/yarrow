import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { sweepDigest } from "@pkg/pq/src/wots";
import { assetByAddress } from "@pkg/shared/src/tokens";
import { PageHeader, Card, Button, Field, Input, Step, Meter, Addr, ErrorState, LoadingRows, Eyebrow } from "../components/ui";
import { RecoveryLoader } from "../components/RecoveryLoader";
import { api, useApi } from "../lib/api";
import { pickLeaf, advanceCounter, pqSign, download } from "../lib/safeOps";
import { fmtUnits } from "../lib/format";
import { play, unlockAudio } from "../lib/audio";
import type { VaultView } from "./SafeDetail";

export default function SafeEmergency({ offline }: { offline?: boolean }) {
  const params = useParams();
  const [typed, setTyped] = useState("");
  const vault = (params.vault ?? (offline && /^0x[0-9a-fA-F]{40}$/.test(typed) ? typed : "")).toLowerCase();
  const v = useApi<VaultView>(vault ? `/v1/safe/${vault}` : null);
  const [master, setMaster] = useState<Uint8Array | null>(null);
  const [bundleNext, setBundleNext] = useState(0);
  const [recipient, setRecipient] = useState("");
  const [progress, setProgress] = useState(0);
  const [phase, setPhase] = useState<"load" | "recipient" | "signing" | "submitting" | "done">("load");
  const [signed, setSigned] = useState<{ leaf: number; signature: string } | null>(null);
  const [result, setResult] = useState<{ moved: { asset: string; amount: string }[]; cancelled: number } | null>(null);
  const [err, setErr] = useState<Error | null>(null);

  const sign = async () => {
    const d = v.data!;
    setErr(null); setPhase("signing"); unlockAudio(); play("alarm");
    try {
      const leaf = pickLeaf(vault, d.recovery.epoch, d.recovery.usedLeaves, bundleNext);
      const digest = sweepDigest(4663, vault, d.recovery.epoch, BigInt(d.actionNonce), recipient.toLowerCase(), d.assets);
      const signature = await pqSign(master!, vault, d.recovery.epoch, d.recovery.root, leaf, digest, setProgress);
      advanceCounter(vault, d.recovery.epoch, leaf); // persisted before submission
      setSigned({ leaf, signature }); play("step");
      setPhase("submitting");
      const r = await api("/v1/safe/recovery/sweep", { method: "POST", json: { vault, leaf, signature, newRecipient: recipient.toLowerCase() } });
      setResult(r); setPhase("done"); play("sweep");
    } catch (e) { setErr(e as Error); setPhase(signed ? "submitting" : "recipient"); play("error"); }
  };

  const sameAsOwner = v.data && recipient.toLowerCase() === v.data.owner;
  const validRecipient = /^0x[0-9a-fA-F]{40}$/.test(recipient);

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader eyebrow={offline ? "Standalone recovery" : "Emergency"} title={<span className="text-danger">Freeze &amp; Sweep</span>}>
        Cancels every pending withdrawal, freezes the Safe and sends everything to a fresh address. Signed on this device with your hash-based recovery key. No wallet or gas needed.
      </PageHeader>
      {offline && !params.vault && (
        <Card className="mb-6"><Field label="Safe address"><Input className="mono" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="0x…" /></Field></Card>
      )}
      {vault && v.loading && <LoadingRows />}
      {vault && v.error && <ErrorState error={v.error} retry={v.reload} />}
      {v.data && (
        <Card className="border-danger/40">
          <div className="mb-6 grid gap-3 sm:grid-cols-3">
            <div><Eyebrow>Safe</Eyebrow><div className="mt-1"><Addr a={vault} link={false} /></div></div>
            <div><Eyebrow>Pending requests</Eyebrow><div className="mono mt-1">{v.data.requests.filter((r) => r.status === "pending").length}</div></div>
            <div><Eyebrow>Assets</Eyebrow><div className="mono mt-1">{v.data.balances.length}</div></div>
          </div>
          {v.data.state === "frozen" && phase !== "done" && <p className="mb-4 text-warn">This Safe is already frozen. A new sweep moves anything deposited since.</p>}
          <ol>
            <Step state={master ? "done" : "active"} title="Load your recovery key">{!master && <div className="mt-3"><RecoveryLoader onLoaded={(m, n) => { setMaster(m); setBundleNext(n); setPhase("recipient"); }} /></div>}</Step>
            <Step state={phase === "recipient" ? "active" : ["signing", "submitting", "done"].includes(phase) ? "done" : "todo"} title="Choose a fresh address">
              {phase === "recipient" && (
                <div className="mt-3 space-y-3">
                  <Field label="Send everything to" hint="Use an address whose key was never on the compromised device." error={sameAsOwner ? "That is the current owner address, which may be compromised." : null}><Input className="mono" value={recipient} onChange={(e) => setRecipient(e.target.value)} placeholder="0x…" /></Field>
                  <Button variant="danger" size="lg" disabled={!validRecipient} onClick={sign}>Sign and sweep</Button>
                </div>
              )}
            </Step>
            <Step state={phase === "signing" ? "active" : ["submitting", "done"].includes(phase) ? "done" : "todo"} title="Verify root and sign">
              {phase === "signing" && <div className="mt-3 space-y-2"><Meter value={progress} max={1024} tone="danger" /><span className="mono-s text-faint">rebuilding key tree {progress} / 1024</span></div>}
              {signed && <span className="mono-s">one-time key #{signed.leaf} used</span>}
            </Step>
            <Step state={phase === "submitting" ? (err ? "error" : "active") : phase === "done" ? "done" : "todo"} title="Submit">
              {phase === "submitting" && err && signed && (
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button variant="danger" onClick={async () => { setErr(null); try { setResult(await api("/v1/safe/recovery/sweep", { method: "POST", json: { vault, leaf: signed.leaf, signature: signed.signature, newRecipient: recipient.toLowerCase() } })); setPhase("done"); play("sweep"); } catch (e) { setErr(e as Error); } }}>Retry submit</Button>
                  <Button variant="ghost" onClick={() => download(`sweep-${vault.slice(2, 8)}.json`, JSON.stringify({ vault, leaf: signed.leaf, signature: signed.signature, newRecipient: recipient.toLowerCase() }))}>Save signed sweep</Button>
                </div>
              )}
            </Step>
          </ol>
          <div className="mt-4"><ErrorState error={err} /></div>
          {result && (
            <div className="mt-6 rounded-[14px] border border-safe/40 bg-safe/5 p-5" role="status">
              <div className="display-m text-safe">Swept and frozen</div>
              <p className="mt-2 text-muted">{result.cancelled} pending request{result.cancelled === 1 ? "" : "s"} cancelled. Payouts to <Addr a={recipient} /> are queued from the company wallet:</p>
              <ul className="mt-3 space-y-1">{result.moved.map((m) => { const a = assetByAddress(m.asset); return <li key={m.asset} className="mono">{fmtUnits(m.amount, a?.decimals ?? 18)} {a?.symbol}</li>; })}</ul>
              <p className="mt-3 text-[13px] text-faint">Next: <Link className="underline" to={`/safe/${vault}/recovery`}>rotate your recovery key</Link>, then unfreeze.</p>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
