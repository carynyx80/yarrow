import { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import { PageHeader, Card, Eyebrow, Button, Badge, Step } from "../components/ui";
import { dur, humanDelay } from "../lib/format";
import { play, unlockAudio } from "../lib/audio";

type Phase = "idle" | "requested" | "alerted" | "verifying" | "swept" | "drained";
const DELAYS = [3600, 6 * 3600, 24 * 3600, 3 * 86400, 7 * 86400];
const VERIFY = ["Signature parsed (leaf 0 of 1,024)", "67 hash chains completed to their ends", "Leaf public key rebuilt", "Merkle path climbed 10 levels", "Root matches the Safe's recovery root"];

export default function Simulator() {
  const [delay, setDelay] = useState(24 * 3600);
  const [phase, setPhase] = useState<Phase>("idle");
  const [elapsed, setElapsed] = useState(0);
  const [vstep, setVstep] = useState(0);
  const timer = useRef<ReturnType<typeof setInterval> | undefined>(undefined);
  const speed = delay / 40; // whole delay plays in ~40 s

  useEffect(() => () => clearInterval(timer.current), []);
  const reset = () => { clearInterval(timer.current); setPhase("idle"); setElapsed(0); setVstep(0); };
  const start = () => {
    unlockAudio(); reset(); setPhase("requested"); play("requested");
    setTimeout(() => { setPhase("alerted"); play("alarm"); }, 1200);
    timer.current = setInterval(() => setElapsed((e) => {
      const n = e + speed / 10;
      if (n >= delay) { clearInterval(timer.current); setPhase((p) => (p === "alerted" || p === "requested" ? "drained" : p)); return delay; }
      return n;
    }), 100);
  };
  const recover = () => {
    clearInterval(timer.current); setPhase("verifying"); setVstep(0);
    VERIFY.forEach((_, i) => setTimeout(() => { setVstep(i + 1); play("step"); if (i === VERIFY.length - 1) setTimeout(() => { setPhase("swept"); play("sweep"); }, 500); }, 600 * (i + 1)));
  };
  const frac = elapsed / delay;

  return (
    <div>
      <PageHeader eyebrow="Simulation, no funds move" title="What happens when a key is stolen">Pick a delay and press Simulate attack. The clock runs fast. Then choose: use your recovery key, or ignore the alert.</PageHeader>
      <div className="grid gap-6 lg:grid-cols-[360px_1fr]">
        <Card>
          <Eyebrow>Withdrawal delay</Eyebrow>
          <div className="mt-4 flex flex-wrap gap-2">
            {DELAYS.map((d) => <button key={d} disabled={phase !== "idle" && phase !== "swept" && phase !== "drained"} onClick={() => setDelay(d)} className={`h-10 rounded-[10px] border px-3 text-[13px] font-semibold ${delay === d ? "border-accent text-accent" : "border-line text-muted"}`}>{humanDelay(d)}</button>)}
          </div>
          <div className="mt-6 flex flex-wrap gap-2">
            <Button onClick={start} disabled={phase === "verifying"}>Simulate attack</Button>
            {phase !== "idle" && <Button variant="ghost" onClick={reset}>Reset</Button>}
          </div>
          <p className="mt-6 text-[13px] text-faint">Uses no real keys and writes nothing anywhere. On a real Safe, the alert arrives on your webhook and in the app.</p>
        </Card>

        <Card className="min-h-[420px]">
          <div className="flex items-center justify-between"><Eyebrow>Timeline</Eyebrow><Badge tone="info">Simulation</Badge></div>
          <ol className="mt-6">
            <Step state={phase === "idle" ? "todo" : "done"} title="Attacker requests a full withdrawal">Using your stolen wallet key, to their own address.</Step>
            <Step state={["idle", "requested"].includes(phase) ? "todo" : "done"} title="Alert fires">You are told within seconds: asset, amount, destination, unlock time.</Step>
            <Step state={phase === "alerted" ? "active" : ["verifying", "swept"].includes(phase) ? "done" : phase === "drained" ? "error" : "todo"} title="The delay runs">
              <div className="mt-2 flex items-center gap-4">
                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-raised"><div className="h-full transition-all" style={{ width: `${frac * 100}%`, background: frac > 0.9 ? "var(--danger)" : frac > 0.5 ? "var(--warn)" : "var(--safe)" }} /></div>
                <span className="mono">{dur(delay - elapsed)}</span>
              </div>
              {phase === "alerted" && (
                <div className="mt-4 flex flex-wrap gap-2">
                  <Button variant="danger" onClick={recover}>Use recovery key</Button>
                  <Button variant="ghost" onClick={() => setElapsed(delay - speed / 10)}>Ignore alert</Button>
                </div>
              )}
            </Step>
            {(phase === "verifying" || phase === "swept") && (
              <Step state={phase === "swept" ? "done" : "active"} title="Hash-based signature verified">
                <ul className="mt-2 space-y-1">{VERIFY.map((v, i) => <li key={v} className={`mono-s ${i < vstep ? "text-safe" : "text-faint"}`}>{i < vstep ? "✓" : "·"} {v}</li>)}</ul>
              </Step>
            )}
          </ol>
          <AnimatePresence>
            {phase === "swept" && (
              <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="mt-6 rounded-[14px] border border-safe/40 bg-safe/5 p-5">
                <div className="display-m text-safe">Swept and frozen</div>
                <p className="mt-2 text-muted">The attacker's request was cancelled. Every asset moved to the fresh address you chose. The Safe stays frozen until you rotate your recovery key.</p>
              </motion.div>
            )}
            {phase === "drained" && (
              <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="mt-6 rounded-[14px] border border-danger/40 bg-danger/5 p-5">
                <div className="display-m text-danger">The delay ran out</div>
                <p className="mt-2 text-muted">Nobody acted on the alert, so the attacker executed the withdrawal. Keep alerts on, and pick a delay long enough that you will see one in time.</p>
              </motion.div>
            )}
          </AnimatePresence>
        </Card>
      </div>
    </div>
  );
}
