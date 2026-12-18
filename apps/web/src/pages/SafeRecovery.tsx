import { useMemo, useState } from "react";
import { useParams } from "react-router-dom";
import { brand } from "@pkg/shared/src/brand";
import { rotateDigest, unfreezeDigest, unhex } from "@pkg/pq/src/wots";
import { newMaster } from "@pkg/pq/src/mnemonic";
import { PageHeader, Card, Eyebrow, Button, Field, Input, Meter, LoadingRows, ErrorState, HashBlock, useToast } from "../components/ui";
import { RecoveryLoader } from "../components/RecoveryLoader";
import { api, useApi } from "../lib/api";
import { pickLeaf, advanceCounter, pqSign, makeBundle, download, printSheet, masterToWords, localCounter } from "../lib/safeOps";
import { pqTree } from "../lib/workers";
import { play } from "../lib/audio";
import type { VaultView } from "./SafeDetail";

export default function SafeRecovery() {
  const { vault = "" } = useParams();
  const v = useApi<VaultView>(`/v1/safe/${vault}`);
  const toast = useToast();
  const [master, setMaster] = useState<Uint8Array | null>(null);
  const [bundleNext, setBundleNext] = useState(0);
  const [progress, setProgress] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<Error | null>(null);
  const [newM, setNewM] = useState<Uint8Array | null>(null);
  const [newRoot, setNewRoot] = useState<string | null>(null);
  const [pass, setPass] = useState("");
  const [saved, setSaved] = useState(false);
  const newWords = useMemo(() => (newM ? masterToWords(newM) : ""), [newM]);

  if (v.loading) return <LoadingRows />;
  if (!v.data) return <ErrorState error={v.error} retry={v.reload} />;
  const d = v.data;
  const used = d.recovery.usedLeaves.length;
  const counter = localCounter(vault, d.recovery.epoch);
  const serverMax = used ? Math.max(...d.recovery.usedLeaves) + 1 : 0;

  const prepareRotation = async () => {
    setErr(null); setBusy("gen");
    const m = newMaster(); setNewM(m);
    try { const r = await pqTree({ master: m, chainId: 4663, vault: vault.toLowerCase(), epoch: d.recovery.epoch + 1 }, setProgress); setNewRoot(r.root); }
    catch (e) { setErr(e as Error); } finally { setBusy(null); }
  };
  const rotate = async () => {
    setErr(null); setBusy("rotate");
    try {
      const leaf = pickLeaf(vault, d.recovery.epoch, d.recovery.usedLeaves, bundleNext);
      const sig = await pqSign(master!, vault, d.recovery.epoch, d.recovery.root, leaf, rotateDigest(4663, vault.toLowerCase(), d.recovery.epoch, BigInt(d.actionNonce), unhex(newRoot!)), setProgress);
      advanceCounter(vault, d.recovery.epoch, leaf);
      await api("/v1/safe/recovery/rotate", { method: "POST", json: { vault, leaf, signature: sig, newRoot } });
      toast({ text: "Recovery key rotated. Use your new words from now on.", tone: "safe" }); play("lock");
      setMaster(newM); setBundleNext(0); setNewM(null); setNewRoot(null); setSaved(false); v.reload();
    } catch (e) { setErr(e as Error); play("error"); } finally { setBusy(null); }
  };
  const unfreeze = async () => {
    setErr(null); setBusy("unfreeze");
    try {
      const leaf = pickLeaf(vault, d.recovery.epoch, d.recovery.usedLeaves, bundleNext);
      const sig = await pqSign(master!, vault, d.recovery.epoch, d.recovery.root, leaf, unfreezeDigest(4663, vault.toLowerCase(), d.recovery.epoch, BigInt(d.actionNonce)), setProgress);
      advanceCounter(vault, d.recovery.epoch, leaf);
      await api("/v1/safe/recovery/unfreeze", { method: "POST", json: { vault, leaf, signature: sig } });
      toast({ text: "Safe unfrozen.", tone: "safe" }); v.reload();
    } catch (e) { setErr(e as Error); play("error"); } finally { setBusy(null); }
  };

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Post-quantum recovery" title="Recovery key">Hash-based one-time keys. Each signs one action, then is retired.</PageHeader>
      <div className="grid gap-4 md:grid-cols-3">
        <Card><Eyebrow>Epoch</Eyebrow><div className="num-hero mt-2">{d.recovery.epoch}</div></Card>
        <Card><Eyebrow>Keys used</Eyebrow><div className="num-hero mt-2">{used}<span className="text-[18px] text-faint"> / 1024</span></div><div className="mt-3"><Meter value={used} max={1024} tone={1024 - used < 64 ? "warn" : "accent"} /></div></Card>
        <Card><Eyebrow>Recovery root</Eyebrow><div className="mt-3"><HashBlock h={d.recovery.root} /></div></Card>
      </div>
      {counter < serverMax && counter > 0 && <div className="rounded-[14px] border border-warn/50 p-4 text-warn">This device's key counter ({counter}) is behind the server ({serverMax}). Another device may have signed with these words. Rotating is recommended.</div>}
      {1024 - used < 64 && <div className="rounded-[14px] border border-warn/50 p-4 text-warn">Fewer than 64 one-time keys remain. Rotate soon.</div>}

      <Card>
        <Eyebrow>Load current key</Eyebrow>
        <div className="mt-4">{master ? <p className="text-safe">Recovery key loaded on this device.</p> : <RecoveryLoader onLoaded={(m, n) => { setMaster(m); setBundleNext(n); }} />}</div>
      </Card>

      {master && (
        <div className="grid gap-4 md:grid-cols-2">
          <Card>
            <h2 className="display-m">Rotate</h2>
            <p className="mt-2 text-muted">Generates 24 new words and replaces the recovery root. Your current words sign the change, so a stolen wallet key cannot do this.</p>
            {!newM ? <Button className="mt-4" busy={busy === "gen"} onClick={prepareRotation}>Generate new words</Button> : !newRoot ? <div className="mt-4"><Meter value={progress} max={1024} /></div> : (
              <div className="mt-4 space-y-3">
                <ol className="grid grid-cols-3 gap-1.5">{newWords.split(" ").map((x, i) => <li key={i} className="mono-s rounded-md border border-line px-2 py-1"><span className="text-faint">{i + 1}</span> {x}</li>)}</ol>
                <Field label="New bundle passphrase"><Input type="password" value={pass} onChange={(e) => setPass(e.target.value)} /></Field>
                <div className="flex flex-wrap gap-2">
                  <Button variant="ghost" disabled={pass.length < 10} onClick={async () => { download(`${brand.slug}-recovery-${vault.slice(2, 8)}-epoch${d.recovery.epoch + 1}.${brand.slug}bundle`, JSON.stringify(await makeBundle(newWords, pass, vault, d.recovery.epoch + 1, newRoot), null, 2)); setSaved(true); }}>Download bundle</Button>
                  <Button variant="ghost" onClick={() => { printSheet(newWords, vault, d.recovery.epoch + 1, newRoot); setSaved(true); }}>Print sheet</Button>
                  <Button disabled={!saved} busy={busy === "rotate"} onClick={rotate}>Sign rotation</Button>
                </div>
              </div>
            )}
          </Card>
          <Card>
            <h2 className="display-m">Unfreeze</h2>
            <p className="mt-2 text-muted">{d.state === "frozen" ? "After a sweep, rotate first, then unfreeze to re-enable owner withdrawals." : "This Safe is not frozen."}</p>
            <Button className="mt-4" variant="ghost" disabled={d.state !== "frozen"} busy={busy === "unfreeze"} onClick={unfreeze}>Sign unfreeze</Button>
          </Card>
          <Card className="md:col-span-2">
            <h2 className="display-m">Re-export bundle</h2>
            <p className="mt-2 text-muted">Encrypt the loaded words again under a new passphrase.</p>
            <div className="mt-4 flex flex-wrap items-end gap-2">
              <div className="w-72"><Field label="Passphrase"><Input type="password" value={pass} onChange={(e) => setPass(e.target.value)} /></Field></div>
              <Button variant="ghost" disabled={pass.length < 10} onClick={async () => download(`${brand.slug}-recovery-${vault.slice(2, 8)}-epoch${d.recovery.epoch}.${brand.slug}bundle`, JSON.stringify(await makeBundle(masterToWords(master), pass, vault, d.recovery.epoch, d.recovery.root, Math.max(counter, serverMax)), null, 2))}>Download</Button>
            </div>
          </Card>
        </div>
      )}
      <ErrorState error={err} />
    </div>
  );
}
