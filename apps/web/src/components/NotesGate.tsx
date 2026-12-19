import { useEffect, useState, type ReactNode } from "react";
import { Card, Button, Field, Input } from "./ui";
import { useNotesLock } from "./Shell";
import * as local from "../lib/vault";

/** Renders children only when the local encrypted note store is unlocked; otherwise create/unlock UI. */
export function NotesGate({ children }: { children: ReactNode }) {
  const unlocked = useNotesLock();
  const [has, setHas] = useState<boolean | null>(null);
  const [passkey, setPasskey] = useState(false), [usePass, setUsePass] = useState(false);
  const [pass, setPass] = useState(""), [pass2, setPass2] = useState("");
  const [err, setErr] = useState<string | null>(null), [busy, setBusy] = useState<"pass" | "key" | null>(null);
  useEffect(() => {
    let live = true;
    Promise.all([local.exists(), local.passkeyRecord().catch(() => null)]).then(([e, rec]) => { if (live) { setHas(e); setPasskey(!!rec); } });
    return () => { live = false; };
  }, [unlocked]);
  if (unlocked) return <>{children}</>;
  if (has === null) return null;
  const go = async () => {
    setErr(null); setBusy("pass");
    try {
      if (has) await local.unlock(pass);
      else { if (pass !== pass2) throw new Error("Passphrases do not match."); await local.create(pass); }
      setPass(""); setPass2("");
    } catch (e) { setErr((e as Error).message); } finally { setBusy(null); }
  };
  const withKey = async () => {
    setErr(null); setBusy("key");
    try { await local.unlockWithPasskey(); } catch (e) { setErr((e as Error).message); } finally { setBusy(null); }
  };
  const showKey = has && passkey && !usePass;
  return (
    <Card className="mx-auto max-w-lg">
      <h2 className="display-m">{has ? "Unlock your notes" : "Set up private notes on this device"}</h2>
      <p className="mt-2 text-muted">{has ? "Your notes and stealth keys are encrypted in this browser." : "Notes and stealth keys are stored only in this browser, encrypted with this passphrase. Nobody else can unlock them, and nobody can reset the passphrase."}</p>
      {showKey ? (
        <div className="mt-5 space-y-3">
          {err && <p className="text-danger" role="alert">{err}</p>}
          <Button className="w-full sm:w-auto" busy={busy === "key"} onClick={withKey}>Unlock with passkey</Button>
          <div><button type="button" className="text-[14px] text-muted underline decoration-line underline-offset-4 hover:text-ink" onClick={() => { setUsePass(true); setErr(null); }}>Use passphrase instead</button></div>
        </div>
      ) : (
        <form className="mt-5 space-y-3" onSubmit={(e) => { e.preventDefault(); go(); }}>
          <Field label="Passphrase"><Input type="password" autoFocus={usePass} autoComplete={has ? "current-password" : "new-password"} value={pass} onChange={(e) => setPass(e.target.value)} /></Field>
          {!has && <Field label="Repeat passphrase" hint="At least 10 characters."><Input type="password" autoComplete="new-password" value={pass2} onChange={(e) => setPass2(e.target.value)} /></Field>}
          {err && <p className="text-danger" role="alert">{err}</p>}
          <div className="flex flex-wrap items-center gap-4">
            <Button type="submit" busy={busy === "pass"}>{has ? "Unlock" : "Create"}</Button>
            {has && passkey && <button type="button" className="text-[14px] text-muted underline decoration-line underline-offset-4 hover:text-ink" onClick={() => { setUsePass(false); setErr(null); }}>Use passkey instead</button>}
          </div>
        </form>
      )}
    </Card>
  );
}
