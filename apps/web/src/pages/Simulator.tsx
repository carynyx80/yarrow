// Attack replay: a stolen wallet key, a withdrawal delay, and three ways to respond.
// Runs entirely in the browser with example numbers. The rules mirror the real Safe; see components/sim/engine.tsx.
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { PageHeader, Card, Eyebrow, Badge, Button } from "../components/ui";
import { Icon } from "../components/icons";
import { isMuted, setMuted, unlockAudio } from "../lib/audio";
import { useAttack, DELAYS, FAST, speedLabel, type Sim } from "../components/sim/engine";
import { Clock, type ClockMode } from "../components/sim/Clock";
import { SafeScene } from "../components/sim/SafeScene";
import { Setup } from "../components/sim/Setup";
import { Outcome } from "../components/sim/Outcome";
import { ActionButton, AlertStack, EventLog, Kbd, RequestCard, SpeedChip, SweepSteps } from "../components/sim/Pieces";

const EASE = [0.2, 0.8, 0.2, 1] as const;
const RUN = new Set(["breach", "live", "regap", "sweeping", "draining"]);

function useWide() {
  const q = "(min-width: 640px)";
  const [w, setW] = useState(() => typeof window !== "undefined" && window.matchMedia(q).matches);
  useEffect(() => { const m = window.matchMedia(q), f = () => setW(m.matches); m.addEventListener("change", f); return () => m.removeEventListener("change", f); }, []);
  return w;
}

export default function Simulator() {
  const { s, start: rawStart, toSetup, setDelay, cancel, freeze, doNothing } = useAttack();
  const reduce = !!useReducedMotion();
  const stageRef = useRef<HTMLDivElement>(null);
  // On narrow screens bring the stage to the top so the clock and actions are visible together.
  const start = () => { rawStart(); if (window.innerWidth < 1024) requestAnimationFrame(() => stageRef.current?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" })); };
  const wide = useWide();
  const [muted, setM] = useState(isMuted());
  const d = DELAYS[s.delayIdx];
  const ref = useRef<Sim>(s); ref.current = s;
  const fns = useRef({ start, toSetup, setDelay, cancel, freeze, doNothing }); fns.current = { start, toSetup, setDelay, cancel, freeze, doNothing };

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
      const tg = e.target as HTMLElement;
      if (tg.closest("input, textarea, select, [contenteditable='true']")) return;
      const k = e.key.toLowerCase(), p = ref.current.phase, f = fns.current;
      if (p === "setup") {
        if (k === "1" || k === "2" || k === "3") f.setDelay(Number(k) - 1);
        if (k === "enter" && !tg.closest("button, a")) { e.preventDefault(); f.start(); }
        return;
      }
      if (p === "won" || p === "lost") {
        if (k === "r") f.start();
        if (k === "escape") f.toSetup();
        return;
      }
      if (k === "c") f.cancel();
      else if (k === "f") f.freeze();
      else if (k === "n") f.doNothing();
      else if (k === "escape") f.toSetup();
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);

  const toggleMute = () => { const m = !muted; setMuted(m); setM(m); if (!m) unlockAudio(); };
  const running = RUN.has(s.phase);
  const frozen = s.scene === "frozen" || s.scene === "swept";
  const attack = s.scene === "attack" && running;
  const clockMode: ClockMode = frozen ? "frozen" : s.phase === "draining" ? "unlocked" : !s.reqShown ? "idle" : "running";

  return (
    <div>
      <AlertStack toasts={s.toasts} />
      <PageHeader eyebrow="Simulator, example numbers only" title="A thief just stole your wallet key."
        actions={<>
          <Badge tone="info">Simulation</Badge>
          <Button variant="ghost" size="sm" onClick={toggleMute} aria-pressed={!muted} aria-label={muted ? "Turn sound on" : "Turn sound off"}>
            {muted ? Icon.mute("h-4 w-4") : Icon.sound("h-4 w-4")}<span>{muted ? "Sound off" : "Sound on"}</span>
          </Button>
        </>}>
        Can you stop them before the delay runs out? A replay of how a real Safe responds, with example balances. Nothing here touches real keys or funds.
      </PageHeader>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.12fr)_minmax(0,1fr)]">
        {/* stage */}
        <div ref={stageRef} className="scroll-mt-[72px] lg:self-start">
        <Card className={`relative overflow-hidden lg:min-h-[520px] transition-[border-color] duration-500 ${attack ? "!border-danger/45" : frozen ? "!border-info/45" : ""}`}>
          <AnimatePresence>
            {(attack || frozen) && (
              <motion.div key={attack ? "a" : "f"} aria-hidden className="pointer-events-none absolute inset-0"
                style={{ background: `radial-gradient(120% 55% at 50% 0%, color-mix(in srgb, ${attack ? "var(--danger)" : "var(--info)"} 13%, transparent), transparent 70%)` }}
                initial={{ opacity: 0 }} animate={attack && !reduce ? { opacity: [0.55, 1, 0.55] } : { opacity: 1 }} exit={{ opacity: 0 }}
                transition={attack && !reduce ? { duration: 2.6, repeat: Infinity, ease: "easeInOut" } : { duration: reduce ? 0 : 0.5 }} />
            )}
          </AnimatePresence>

          <div className="relative">
            {s.phase === "setup" && <Setup delayIdx={s.delayIdx} setDelay={setDelay} onStart={start} best={s.best} />}
            {(s.phase === "won" || s.phase === "lost") && <Outcome s={s} delay={d.s} onReplay={start} onSetup={toSetup} />}

            {running && (
              <div data-testid="sim-stage">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <span className={`h-2 w-2 rounded-full ${frozen ? "bg-info" : s.reqShown ? "bg-danger" : "bg-line-strong"} ${attack && !reduce ? "animate-pulse" : ""}`} />
                    <span className={`eyebrow ${frozen ? "!text-info" : s.reqShown ? "!text-danger" : ""}`}>
                      {frozen ? "Safe frozen" : s.phase === "draining" ? "Delay over" : s.reqShown ? "Under attack" : "Simulation starting"}
                    </span>
                  </div>
                  <SpeedChip label={s.fast ? `×${FAST}, ${speedLabel(s.delayIdx, true)}` : speedLabel(s.delayIdx, false)} fast={s.fast} />
                </div>

                <div className="mt-4 sm:mt-5"><Clock total={d.s} elapsed={s.elapsed} mode={clockMode} size={wide ? 248 : 184} /></div>

                <div className="mt-5 min-h-[104px]">
                  {s.reqShown && <RequestCard no={s.reqNo} status={s.reqStatus} shakeKey={s.reqNo} />}
                </div>

                <AnimatePresence>
                  {s.cancels >= 2 && (s.phase === "live" || s.phase === "regap") && (
                    <motion.p initial={reduce ? false : { opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.3, ease: EASE }}
                      className="mt-3 overflow-hidden rounded-[12px] border border-warn/40 bg-warn/[.06] px-3 py-2.5 text-[13px] text-warn" data-testid="sim-hint">
                      They hold the same key. Cancelling buys time, but it can't lock them out. Freeze & sweep can.
                    </motion.p>
                  )}
                </AnimatePresence>

                <div className="mt-4">
                  {s.phase === "sweeping" ? <SweepSteps step={s.sweepStep} />
                    : s.phase === "draining" ? <p className="rounded-[12px] border border-danger/40 bg-danger/[.06] p-3 text-[14px] text-danger">The delay is over. The thief executes the withdrawal.</p>
                    : (
                      <>
                        <div className="grid gap-2 sm:grid-cols-3">
                          <ActionButton k="C" tone="cancel" title="Cancel request" sub="Wallet key. The thief has it too." onClick={cancel} disabled={s.phase !== "live" || s.reqStatus !== "waiting"} testId="sim-cancel" />
                          <ActionButton k="F" tone="freeze" title="Freeze & sweep" sub="Recovery words. Locks the Safe." onClick={freeze} disabled={s.phase !== "live" && s.phase !== "regap"} testId="sim-freeze" />
                          <ActionButton k="N" tone="nothing" title="Do nothing" sub={s.fast ? "Fast-forwarding…" : "Let the clock run."} onClick={doNothing} disabled={s.phase !== "live" || s.fast} testId="sim-nothing" />
                        </div>
                        <p className="mt-3 min-h-5 text-[12px] text-faint" aria-live="polite">
                          {s.phase === "regap" ? "Cancelled. Watching for the thief's next move…" : s.phase === "breach" || !s.reqShown ? "Something is happening on your Safe…" : "Every second counts. Your reaction time is measured from the latest alert."}
                        </p>
                      </>
                    )}
                </div>
              </div>
            )}
          </div>

          {/* breach beat */}
          <AnimatePresence>
            {s.phase === "breach" && !s.reqShown && (
              <motion.div key="breach" className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-bg/90 px-6 text-center backdrop-blur-[6px]"
                initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: reduce ? 0 : 0.35, ease: EASE }} data-testid="sim-breach">
                <motion.div className="mono-s text-danger" initial={reduce ? false : { opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: reduce ? 0 : 0.15, duration: 0.4 }}>02:14, simulated</motion.div>
                <motion.div className="display-m mt-3 max-w-md [text-wrap:balance]" initial={reduce ? false : { opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: reduce ? 0 : 0.3, duration: 0.5, ease: EASE }}>
                  Someone is signing with your wallet key.
                </motion.div>
                <motion.div className="mt-6 h-px w-48 origin-left bg-danger" initial={reduce ? { scaleX: 1 } : { scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ delay: reduce ? 0 : 0.45, duration: reduce ? 0 : 1, ease: EASE }} />
              </motion.div>
            )}
          </AnimatePresence>
        </Card>
        </div>

        {/* safe + log */}
        <div className="space-y-6">
          <Card>
            <div className="mb-4 flex items-center justify-between"><Eyebrow>Your Safe</Eyebrow><Badge>Example balance</Badge></div>
            <SafeScene scene={s.scene} delayLabel={d.label} />
          </Card>
          <Card>
            <div className="mb-4 flex items-center justify-between"><Eyebrow>What happened</Eyebrow>{s.log.length > 0 && <span className="mono-s text-faint">simulated time</span>}</div>
            <div className="max-h-[420px] overflow-y-auto pr-1"><EventLog items={s.log} /></div>
          </Card>
        </div>
      </div>

      <div className="mt-6 hidden flex-wrap items-center gap-x-5 gap-y-2 text-[12px] text-faint sm:flex">
        <span className="inline-flex items-center gap-1.5"><Kbd>1</Kbd><Kbd>2</Kbd><Kbd>3</Kbd> delay</span>
        <span className="inline-flex items-center gap-1.5"><Kbd>Enter</Kbd> start</span>
        <span className="inline-flex items-center gap-1.5"><Kbd>C</Kbd> cancel</span>
        <span className="inline-flex items-center gap-1.5"><Kbd>F</Kbd> freeze & sweep</span>
        <span className="inline-flex items-center gap-1.5"><Kbd>N</Kbd> do nothing</span>
        <span className="inline-flex items-center gap-1.5"><Kbd>R</Kbd> replay</span>
        <span className="inline-flex items-center gap-1.5"><Kbd>Esc</Kbd> back to setup</span>
      </div>
    </div>
  );
}
