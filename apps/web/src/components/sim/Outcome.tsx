// Win and loss screens for the attack replay.
import { Link } from "react-router-dom";
import { motion, useReducedMotion } from "motion/react";
import { Button, Badge } from "../ui";
import { dur } from "../../lib/format";
import { params } from "@pkg/shared/src/params";
import type { Sim } from "./engine";

const EASE = [0.2, 0.8, 0.2, 1] as const;
const secs = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

function Stat({ label, value, extra, i }: { label: string; value: string; extra?: React.ReactNode; i: number }) {
  const reduce = useReducedMotion();
  return (
    <motion.div initial={reduce ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, delay: 0.25 + i * 0.08, ease: EASE }}
      className="min-w-0 rounded-[12px] border border-line bg-raised/50 p-3">
      <div className="text-[11px] font-semibold uppercase tracking-[.12em] text-faint">{label}</div>
      <div className="mono mt-1 truncate text-[15px] leading-6 text-ink sm:text-[17px]">{value}</div>
      {extra && <div className="mt-1">{extra}</div>}
    </motion.div>
  );
}

export function Outcome({ s, delay, onReplay, onSetup }: { s: Sim; delay: number; onReplay: () => void; onSetup: () => void }) {
  const reduce = useReducedMotion();
  const won = s.phase === "won";
  const left = Math.max(delay - s.elapsed, 0);
  const title = won ? "You stopped the thief." : s.lostBy === "cancel" ? `Cancelled ${s.cancels} time${s.cancels === 1 ? "" : "s"}. Still drained.` : "The delay ran out.";
  const why = won
    ? "Your recovery key cancelled every pending request, froze the Safe and paid everything to your backup address. The stolen wallet key can't move anything out of a frozen Safe."
    : s.lostBy === "cancel"
      ? "Cancelling works, but the thief signs with the same wallet key, so each cancel just restarts the clock. They only need you to miss one. Only the recovery key can freeze the Safe and lock them out."
      : `Nobody acted during the delay, so once it unlocked the thief executed the withdrawal (a request stays executable for ${params.safe.executionWindow / 3600} hours after unlocking). A delay only protects you if someone answers the alert.`;
  return (
    <motion.div initial={reduce ? false : { opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease: EASE }} data-testid={won ? "sim-won" : "sim-lost"}>
      <div className="flex items-center gap-3">
        <motion.div initial={reduce ? false : { scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: "spring", stiffness: 260, damping: 18, delay: 0.05 }}
          className={`flex h-12 w-12 items-center justify-center rounded-full border-2 ${won ? "border-info bg-info/10 text-info" : "border-danger bg-danger/10 text-danger"}`}>
          {won
            ? <svg viewBox="0 0 24 24" className="h-6 w-6" aria-hidden><path d="M12 3 5 6v5c0 4.5 3 8 7 10 4-2 7-5.5 7-10V6z" stroke="currentColor" strokeWidth="1.6" fill="none" /><path d="M9 12l2 2 4-4" stroke="currentColor" strokeWidth="1.8" fill="none" strokeLinecap="round" /></svg>
            : <svg viewBox="0 0 24 24" className="h-6 w-6" aria-hidden><path d="M12 7v6M12 16.5v.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /><circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.6" fill="none" /></svg>}
        </motion.div>
        <div>
          <div className={`eyebrow ${won ? "!text-info" : "!text-danger"}`}>{won ? "Funds safe" : "Funds lost"}</div>
          <div className="text-[12px] text-faint">Simulation with example numbers</div>
        </div>
      </div>
      <h2 className="display-m mt-5">{title}</h2>
      <p className="mt-3 text-muted">{why}</p>

      <div className="mt-6 grid grid-cols-3 gap-2">
        {won ? <>
          <Stat i={0} label="Reaction" value={s.reactionMs != null ? secs(s.reactionMs) : "None"}
            extra={s.newBest ? <Badge tone="safe">New best</Badge> : s.best != null ? <span className="text-[12px] text-faint">Best {secs(s.best)}</span> : undefined} />
          <Stat i={1} label="To spare" value={dur(left)} />
          <Stat i={2} label="Cancels" value={String(s.cancels)} />
        </> : <>
          <Stat i={0} label="Cancels" value={String(s.cancels)} />
          <Stat i={1} label="Requests" value={String(s.reqNo)} />
          <Stat i={2} label="Best" value={s.best != null ? secs(s.best) : "None"} />
        </>}
      </div>

      <p className="mt-5 rounded-[12px] border border-line p-3 text-[13px] text-muted">
        {won
          ? "On a real Safe, the next step is to rotate to a fresh recovery key. The Safe can only be unfrozen after that rotation."
          : "The winning move is Freeze & sweep: your 24 recovery words cancel every request, freeze the Safe and move everything to a backup address, at any point during the delay."}
      </p>

      <div className="mt-6 flex flex-wrap items-center gap-2">
        <Button onClick={onReplay} data-testid="sim-replay">Replay</Button>
        <Link to="/safe/new" className="inline-flex h-11 items-center justify-center rounded-[10px] border border-accent px-4 text-[14px] font-semibold text-accent transition hover:bg-accent/10">Create a real Safe</Link>
        <button onClick={onSetup} className="h-11 px-3 text-[14px] font-medium text-muted underline-offset-4 hover:text-ink hover:underline">Change delay</button>
      </div>
    </motion.div>
  );
}
