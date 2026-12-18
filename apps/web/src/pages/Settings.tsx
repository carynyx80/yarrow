import { useState } from "react";
import { PageHeader, Card, Eyebrow, Button, Addr } from "../components/ui";
import { getTheme, setTheme, type ThemePref } from "../lib/settings";
import { isMuted, setMuted, unlockAudio, play } from "../lib/audio";
import { CHAIN } from "../lib/wallet";
import { COMPANY_WALLET } from "@pkg/shared/src/params";
import * as local from "../lib/vault";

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
