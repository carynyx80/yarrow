import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { brand } from "@pkg/shared/src/brand";
import { assetBySymbol } from "@pkg/shared/src/tokens";
import { PageHeader, Card, Button, Field, Input, Step, Meter, Eyebrow, Addr } from "../components/ui";
import { useWallet, waitForTx } from "../lib/wallet";
import { useConfig } from "../lib/hooks";
import { api } from "../lib/api";
import { humanDelay, fmtUnits } from "../lib/format";
import { play } from "../lib/audio";
import { predictVault, randomSalt, signOwner, makeBundle, download, printSheet, masterToWords } from "../lib/safeOps";
import { pqTree } from "../lib/workers";
import { newMaster } from "@pkg/pq/src/mnemonic";

const DELAYS = [3600, 6 * 3600, 24 * 3600, 3 * 86400, 7 * 86400];
type Stage = "delay" | "generate" | "words" | "confirm" | "pay" | "done";

export default function SafeNew() {
  const w = useWallet();
  const cfg = useConfig();
  const nav = useNavigate();
  const [stage, setStage] = useState<Stage>("delay");
  const [delay, setDelay] = useState(24 * 3600);
  const [salt] = useState(randomSalt);
  const [master, setMaster] = useState<Uint8Array | null>(null);
  const [root, setRoot] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);
  const [pass, setPass] = useState(""), [pass2, setPass2] = useState("");
  const [saved, setSaved] = useState(false);
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [status, setStatus] = useState("");

  const vault = w.address ? predictVault(w.address, salt) : null;
  const words = useMemo(() => (master ? masterToWords(master) : ""), [master]);
  const checks = useMemo(() => { const s = new Set<number>(); while (s.size < 3) s.add(Math.floor(Math.random() * 24)); return [...s].sort((a, b) => a - b); }, [master]); // eslint-disable-line react-hooks/exhaustive-deps
  const fee = BigInt(cfg.data?.setupFee ?? "0");

  const generate = async () => {
    if (!vault) return;
    setErr(null); setStage("generate");
    const m = newMaster();
    setMaster(m);
    try {
      const r = await pqTree({ master: m, chainId: 4663, vault, epoch: 0 }, setProgress);
      setRoot(r.root); setStage("words"); play("lock");
    } catch (e) { setErr((e as Error).message); setStage("delay"); }
  };

  const saveBundle = async () => {
    if (pass.length < 10) return setErr("Use a bundle passphrase of at least 10 characters.");
    if (pass !== pass2) return setErr("Passphrases do not match.");
    setErr(null); setBusy(true);
    try {
      const b = await makeBundle(words, pass, vault!, 0, root!);
      download(`${brand.slug}-recovery-${vault!.slice(2, 8)}-epoch0.${brand.slug}bundle`, JSON.stringify(b, null, 2));
      setSaved(true);
    } finally { setBusy(false); }
  };

  const create = async () => {
    setErr(null); setBusy(true);
    try {
      let setupTx: string | undefined;
      if (fee > 0n) {
        setStatus("Confirm the setup fee in your wallet…");
        setupTx = await w.sendTagged(assetBySymbol("USDG")!.address, fee, "setup", vault!);
        setStatus("Waiting for the setup fee to confirm…");
        await waitForTx(setupTx as `0x${string}`);
      }
      setStatus("Sign the Safe details in your wallet…");
      const sig = await signOwner(w.signMessage, { action: "create_vault", vault: vault!, owner: w.address!, recoveryRoot: root!, delay, userSalt: salt });
      setStatus("Creating your Safe…");
      await api("/v1/safe/create", { method: "POST", json: { owner: w.address, userSalt: salt, recoveryRoot: root, delay, setupTx, ...sig } });
      play("lock"); setStage("done");
      setTimeout(() => nav(`/safe/${vault}`), 900);
    } catch (e) { setErr((e as Error).message); play("error"); } finally { setBusy(false); setStatus(""); }
  };

  const confirmed = checks.every((i) => answers[i]?.trim().toLowerCase() === words.split(" ")[i]);
  const st = (s: Stage) => { const order: Stage[] = ["delay", "generate", "words", "confirm", "pay", "done"]; const a = order.indexOf(stage), b = order.indexOf(s); return a > b ? "done" : a === b ? "active" : "todo"; };

  if (!w.address) return <div><PageHeader eyebrow="New Safe" title="Create a Safe" /><Card><p className="text-muted">Connect the wallet that will own this Safe.</p><Button className="mt-4" onClick={() => w.connect().catch((e) => setErr(e.message))}>Connect</Button>{err && <p className="mt-3 text-danger">{err}</p>}</Card></div>;

  return (
    <div>
      <PageHeader eyebrow="New Safe" title="Create a Safe">Five steps. Your recovery words are generated on this device and never sent anywhere.</PageHeader>
      <div className="grid gap-6 lg:grid-cols-[280px_1fr]">
        <Card><ol>
          <Step state={st("delay")} title="Choose a delay" />
          <Step state={st("generate") === "active" ? "active" : st("generate")} title="Generate recovery key" />
          <Step state={st("words")} title="Back up the words" />
          <Step state={st("confirm")} title="Confirm 3 words" />
          <Step state={st("pay")} title={fee > 0n ? "Pay setup fee and create" : "Create"} />
        </ol></Card>
        <Card>
          <div className="mb-5"><Eyebrow>Safe address (reserved for you)</Eyebrow><div className="mt-2"><Addr a={vault} link={false} /></div></div>
          {stage === "delay" && (
            <div className="space-y-5">
              <p className="text-muted">Every owner withdrawal waits this long before it can execute. Longer is safer: it is the time you have to notice an alert and sweep. You can lengthen it any time; shortening waits at least 48 hours.</p>
              <div className="flex flex-wrap gap-2">{DELAYS.map((d) => <button key={d} onClick={() => setDelay(d)} className={`h-11 rounded-[10px] border px-4 font-semibold ${delay === d ? "border-accent text-accent" : "border-line text-muted"}`}>{humanDelay(d)}</button>)}</div>
              <Button onClick={generate}>Continue</Button>
            </div>
          )}
          {stage === "generate" && (
            <div className="space-y-4" aria-live="polite">
              <p className="text-muted">Building 1,024 one-time hash-based keys and their Merkle tree…</p>
              <Meter value={progress} max={1024} />
              <p className="mono text-faint">{progress} / 1024</p>
            </div>
          )}
          {stage === "words" && (
            <div className="space-y-5">
              <p className="text-muted">These 24 words are your recovery key. Anyone who has them can sweep this Safe; if you lose them, nobody can restore them. Write them down or print the sheet, and download the encrypted bundle.</p>
              <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4">{words.split(" ").map((x, i) => <li key={i} className="rounded-[10px] border border-line px-3 py-2"><span className="mono-s text-faint">{String(i + 1).padStart(2, "0")}</span> <span className="mono">{x}</span></li>)}</ol>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Bundle passphrase"><Input type="password" value={pass} onChange={(e) => setPass(e.target.value)} autoComplete="new-password" /></Field>
                <Field label="Repeat passphrase"><Input type="password" value={pass2} onChange={(e) => setPass2(e.target.value)} autoComplete="new-password" /></Field>
              </div>
              {err && <p className="text-danger">{err}</p>}
              <div className="flex flex-wrap gap-2">
                <Button variant="ghost" onClick={saveBundle} busy={busy}>Download encrypted bundle</Button>
                <Button variant="ghost" onClick={() => { try { printSheet(words, vault!, 0, root!); setSaved(true); } catch (e) { setErr((e as Error).message); } }}>Print recovery sheet</Button>
                <Button disabled={!saved} onClick={() => setStage("confirm")}>I saved them</Button>
              </div>
            </div>
          )}
          {stage === "confirm" && (
            <div className="space-y-4">
              <p className="text-muted">Enter these words from your backup.</p>
              <div className="grid gap-3 sm:grid-cols-3">{checks.map((i) => <Field key={i} label={`Word ${i + 1}`}><Input autoComplete="off" spellCheck={false} className="mono" value={answers[i] ?? ""} onChange={(e) => setAnswers({ ...answers, [i]: e.target.value })} /></Field>)}</div>
              <div className="flex gap-2"><Button variant="ghost" onClick={() => setStage("words")}>Back</Button><Button disabled={!confirmed} onClick={() => setStage("pay")}>Continue</Button></div>
            </div>
          )}
          {stage === "pay" && (
            <div className="space-y-4">
              <dl className="grid gap-3 sm:grid-cols-2">
                <div><dt className="label text-faint">Owner</dt><dd><Addr a={w.address} /></dd></div>
                <div><dt className="label text-faint">Delay</dt><dd className="mono">{humanDelay(delay)}</dd></div>
                <div><dt className="label text-faint">Setup fee</dt><dd className="mono">{fee > 0n ? `${fmtUnits(fee, 6)} USDG` : "None"}</dd></div>
                <div><dt className="label text-faint">Paid to</dt><dd><Addr a={cfg.data?.companyWallet} /></dd></div>
              </dl>
              {status && <p className="text-muted" aria-live="polite">{status}</p>}
              {err && <p className="text-danger" role="alert">{err}</p>}
              <Button size="lg" onClick={create} busy={busy}>{fee > 0n ? "Pay fee and create Safe" : "Create Safe"}</Button>
            </div>
          )}
          {stage === "done" && <div className="display-m text-safe">Safe created.</div>}
        </Card>
      </div>
    </div>
  );
}
