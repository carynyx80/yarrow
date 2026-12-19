import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { PageHeader, Card, Eyebrow, Button, Addr, Badge, Field, Input, useToast } from "../components/ui";
import { useNotesLock } from "../components/Shell";
import { getTheme, setTheme, type ThemePref } from "../lib/settings";
import { isMuted, setMuted, unlockAudio, play } from "../lib/audio";
import { CHAIN } from "../lib/wallet";
import { COMPANY_WALLET } from "@pkg/shared/src/params";
import * as local from "../lib/vault";
import { maybeSupported, PasskeyUnsupported, UNSUPPORTED_MSG, type PasskeyRecord } from "../lib/passkey";

const linkCls = "text-[14px] text-muted underline decoration-line underline-offset-4 hover:text-ink";

/** Passkey unlock for local notes: add while unlocked, remove any time. */
function PasskeyCard() {
  const unlocked = useNotesLock();
  const toast = useToast();
  const [rec, setRec] = useState<PasskeyRecord | null | undefined>(undefined);
  const [supported, setSupported] = useState(true), [has, setHas] = useState(false);
  const [busy, setBusy] = useState(false), [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    Promise.all([local.passkeyRecord().catch(() => null), maybeSupported(), local.exists()]).then(([r, s, e]) => { if (live) { setRec(r); setSupported(s); setHas(e); } });
    return () => { live = false; };
  }, [unlocked]);
  const add = async () => {
    setErr(null); setBusy(true);
    try { setRec(await local.addPasskey()); toast({ text: "Passkey added. You can now unlock notes on this device with it.", tone: "safe" }); }
    catch (e) { if (e instanceof PasskeyUnsupported) setSupported(false); else setErr((e as Error).message); }
    finally { setBusy(false); }
  };
  const remove = async () => {
    setErr(null); setBusy(true);
    try { await local.removePasskey(); setRec(null); toast({ text: "Passkey removed. Use your passphrase to unlock.", tone: "info" }); }
    catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  if (rec === undefined) return <Card><Eyebrow>Unlock with passkey</Eyebrow></Card>;
  return (
    <Card>
      <div className="flex items-center justify-between gap-3"><Eyebrow>Unlock with passkey</Eyebrow>{rec && <Badge tone="safe">On</Badge>}</div>
      <p className="mt-3 text-muted">Use Face ID, Touch ID, Windows Hello or a security key to unlock notes on this device. It isn't a backup: if you lose this device you still need your notes backup and its passphrase.</p>
      {rec ? (
        <>
          <p className="mono-s mt-3 text-faint">Added {new Date(rec.createdAt).toLocaleDateString()}</p>
          <div className="mt-4"><Button variant="ghost" busy={busy} onClick={remove}>Remove passkey</Button></div>
        </>
      ) : !supported ? (
        <p className="mt-4 text-[14px] text-warn" role="status">{UNSUPPORTED_MSG}</p>
      ) : unlocked ? (
        <div className="mt-4"><Button variant="outline" busy={busy} onClick={add}>Add passkey</Button></div>
      ) : (
        <p className="mt-4 text-[14px] text-muted"><Link className={linkCls} to="/cash/notes">{has ? "Unlock your notes" : "Set up private notes"}</Link> to add a passkey.</p>
      )}
      {err && <p className="mt-3 text-danger" role="alert">{err}</p>}
    </Card>
  );
}

/** Change the notes passphrase. Only re-seals the vault's data key, so an enrolled passkey keeps working. */
function PassphraseCard() {
  const unlocked = useNotesLock();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [cur, setCur] = useState(""), [next, setNext] = useState(""), [next2, setNext2] = useState("");
  const [busy, setBusy] = useState(false), [err, setErr] = useState<string | null>(null);
  useEffect(() => { if (!unlocked) setOpen(false); }, [unlocked]);
  const reset = () => { setCur(""); setNext(""); setNext2(""); setErr(null); };
  const go = async () => {
    setErr(null); setBusy(true);
    try {
      if (next !== next2) throw new Error("New passphrases do not match.");
      await local.changePassphrase(cur, next);
      reset(); setOpen(false); toast({ text: "Notes passphrase changed.", tone: "safe" });
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <Card>
      <Eyebrow>Notes passphrase</Eyebrow>
      <p className="mt-3 text-muted">Changes the passphrase for notes on this device. Existing backup files keep the passphrase they were made with.</p>
      {!unlocked ? <p className="mt-4 text-[14px] text-muted">Unlock your notes to change it.</p>
        : !open ? <div className="mt-4"><Button variant="ghost" onClick={() => setOpen(true)}>Change passphrase</Button></div>
        : (
          <form className="mt-4 space-y-3" onSubmit={(e) => { e.preventDefault(); go(); }}>
            <Field label="Current passphrase"><Input type="password" autoComplete="current-password" value={cur} onChange={(e) => setCur(e.target.value)} /></Field>
            <Field label="New passphrase" hint="At least 10 characters."><Input type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} /></Field>
            <Field label="Repeat new passphrase"><Input type="password" autoComplete="new-password" value={next2} onChange={(e) => setNext2(e.target.value)} /></Field>
            {err && <p className="text-danger" role="alert">{err}</p>}
            <div className="flex flex-wrap gap-2"><Button type="submit" busy={busy}>Save</Button><Button type="button" variant="ghost" onClick={() => { reset(); setOpen(false); }}>Cancel</Button></div>
          </form>
        )}
    </Card>
  );
}

export default function Settings({ onReplayIntro }: { onReplayIntro: () => void }) {
  const [theme, setT] = useState<ThemePref>(getTheme());
  const [muted, setM] = useState(isMuted());
  const opt = (v: ThemePref, l: string) => (
    <button key={v} onClick={() => { setTheme(v); setT(v); }} className={`h-11 rounded-[10px] border px-4 font-semibold ${theme === v ? "border-accent text-accent" : "border-line text-muted"}`}>{l}</button>
  );
  return (
    <div>
      <PageHeader eyebrow="Preferences" title="Settings" />
      <div className="grid gap-4 md:grid-cols-2">
        <Card><Eyebrow>Theme</Eyebrow><div className="mt-4 flex flex-wrap gap-2">{opt("dark", "Dark")}{opt("light", "Light")}{opt("system", "System")}</div></Card>
        <Card><Eyebrow>Sound</Eyebrow><div className="mt-4 flex flex-wrap gap-2">
          <Button variant={muted ? "ghost" : "primary"} onClick={() => { setMuted(!muted); setM(!muted); unlockAudio(); if (muted) setTimeout(() => play("chime"), 50); }}>{muted ? "Turn sound on" : "Turn sound off"}</Button>
          <Button variant="ghost" onClick={() => { unlockAudio(); play("chime"); }}>Test</Button></div></Card>
        <Card><Eyebrow>Intro</Eyebrow><div className="mt-4"><Button variant="ghost" onClick={onReplayIntro}>Replay intro</Button></div></Card>
        <Card><Eyebrow>Notes lock</Eyebrow><p className="mt-3 text-muted">Notes lock automatically after 15 minutes without activity.</p><div className="mt-4"><Button variant="ghost" onClick={() => local.lock()}>Lock now</Button></div></Card>
        <PasskeyCard />
        <PassphraseCard />
        <Card className="md:col-span-2"><Eyebrow>Network</Eyebrow>
          <dl className="mt-4 grid gap-3 sm:grid-cols-2">
            <div><dt className="label text-faint">Chain</dt><dd className="mono">{CHAIN.name} · {CHAIN.id}</dd></div>
            <div><dt className="label text-faint">RPC</dt><dd className="mono break-all">{CHAIN.rpc}</dd></div>
            <div><dt className="label text-faint">Explorer</dt><dd className="mono break-all">{CHAIN.explorer}</dd></div>
            <div><dt className="label text-faint">Company wallet</dt><dd><Addr a={COMPANY_WALLET} /></dd></div>
          </dl>
        </Card>
      </div>
    </div>
  );
}
