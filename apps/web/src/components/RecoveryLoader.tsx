import { brand } from "@pkg/shared/src/brand";
import { useState } from "react";
import { Button, Field, Input, Textarea } from "./ui";
import { openBundle, wordsToMaster } from "../lib/safeOps";

/** Loads the recovery master secret from an encrypted bundle file or from the 24 words. Nothing leaves the device. */
export function RecoveryLoader({ onLoaded }: { onLoaded: (master: Uint8Array, bundleNext: number) => void }) {
  const [mode, setMode] = useState<"file" | "words">("file");
  const [file, setFile] = useState<string | null>(null);
  const [pass, setPass] = useState("");
  const [words, setWords] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setErr(null); setBusy(true);
    try {
      if (mode === "file") { const { master, bundle } = await openBundle(file!, pass); onLoaded(master, bundle.nextLeaf ?? 0); }
      else onLoaded(wordsToMaster(words), 0);
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        {(["file", "words"] as const).map((m) => <button key={m} onClick={() => setMode(m)} className={`h-10 rounded-[10px] border px-3 text-[13px] font-semibold ${mode === m ? "border-accent text-accent" : "border-line text-muted"}`}>{m === "file" ? "Bundle file" : "24 words"}</button>)}
      </div>
      {mode === "file" ? (
        <>
          <Field label={`Recovery bundle (.${brand.slug}bundle)`}><input type="file" accept={`.${brand.slug}bundle,.cairnbundle,application/json`} className="block w-full text-[14px] text-muted file:mr-3 file:h-10 file:rounded-[10px] file:border file:border-line file:bg-raised file:px-3 file:text-ink" onChange={async (e) => setFile(await e.target.files?.[0]?.text() ?? null)} /></Field>
          <Field label="Bundle passphrase"><Input type="password" autoComplete="off" value={pass} onChange={(e) => setPass(e.target.value)} /></Field>
        </>
      ) : (
        <Field label="Recovery words" hint="24 words separated by spaces. Typed here, never sent anywhere."><Textarea rows={4} autoComplete="off" spellCheck={false} className="mono" value={words} onChange={(e) => setWords(e.target.value)} /></Field>
      )}
      {err && <p className="text-danger" role="alert">{err}</p>}
      <Button onClick={go} busy={busy} disabled={mode === "file" ? !file || !pass : words.trim().split(/\s+/).length !== 24}>Load recovery key</Button>
    </div>
  );
}
