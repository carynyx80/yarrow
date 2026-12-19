// Small building blocks for the attack replay.
import type { ReactNode } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Mark } from "../Mark";
import { brand } from "@pkg/shared/src/brand";
import { params } from "@pkg/shared/src/params";
import { EXAMPLE, fmtEth, fmtUsdg, tStamp, type LogItem, type ReqStatus, type Toast } from "./engine";

const EASE = [0.2, 0.8, 0.2, 1] as const;

export const Kbd = ({ children }: { children: ReactNode }) =>
  <kbd className="mono-s inline-flex h-5 min-w-5 items-center justify-center rounded-[5px] border border-line-strong bg-raised px-1 text-faint">{children}</kbd>;

/** Phone-style notification, mirroring the Safe's real alerts (on request, at 50% and at 90% of the delay). */
export function AlertStack({ toasts }: { toasts: Toast[] }) {
  const reduce = useReducedMotion();
  return (
    <div className="pointer-events-none fixed inset-x-3 top-3 z-[70] flex flex-col gap-2 md:inset-x-auto md:right-5 md:top-5 md:w-[380px]" aria-live="assertive">
      <AnimatePresence initial={false}>
        {toasts.map((t) => (
          <motion.div key={t.id} layout={!reduce}
            initial={reduce ? { opacity: 0 } : { opacity: 0, y: -24, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, y: -12 }} transition={{ duration: reduce ? 0 : 0.42, ease: EASE }}
            className="flex gap-3 rounded-[16px] border border-line-strong bg-overlay/95 p-3.5 shadow-[var(--shadow-2)] backdrop-blur-[16px]" data-testid="sim-alert">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border border-line bg-surface"><Mark size={22} /></div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-[.12em] text-faint">{brand.name} · Safe alert</span>
                <span className="flex items-center gap-1.5 text-[11px] text-faint"><span className={`h-1.5 w-1.5 rounded-full ${t.tone === "danger" ? "bg-danger" : t.tone === "warn" ? "bg-warn" : "bg-safe"}`} />now</span>
              </div>
              <div className="mt-0.5 text-[14px] font-semibold leading-5">{t.title}</div>
              <div className="mt-0.5 text-[13px] leading-[18px] text-muted">{t.body}</div>
            </div>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}

const STATUS: Record<ReqStatus, [string, string]> = {
  waiting: ["Pending", "text-danger"], cancelled: ["Cancelled by you", "text-muted"],
  executed: ["Executed", "text-danger"], swept: ["Cancelled by sweep", "text-info"],
};
export function RequestCard({ no, status, shakeKey }: { no: number; status: ReqStatus; shakeKey: number }) {
  const reduce = useReducedMotion();
  const live = status === "waiting" || status === "executed";
  return (
    <motion.div key={shakeKey}
      initial={reduce ? false : { opacity: 0, y: 10 }}
      animate={reduce ? { opacity: 1 } : { opacity: 1, y: 0, x: [0, -5, 5, -3, 3, 0] }}
      transition={{ duration: 0.5, ease: EASE, x: { duration: 0.45, delay: 0.15 } }}
      className={`rounded-[14px] border p-4 transition-colors ${live ? "border-danger/50 bg-danger/[.06]" : status === "swept" ? "border-info/40 bg-info/[.05]" : "border-line bg-raised/40"}`}
      data-testid="sim-request">
      <div className="flex items-center justify-between gap-3">
        <span className={`text-[11px] font-semibold uppercase tracking-[.12em] ${live ? "text-danger" : "text-faint"}`}>Withdrawal #{no}</span>
        <span className={`whitespace-nowrap text-[12px] font-semibold ${STATUS[status][1]}`}>{STATUS[status][0]}</span>
      </div>
      <div className={`mt-2 flex flex-wrap items-baseline gap-x-2 ${status === "cancelled" || status === "swept" ? "text-faint line-through decoration-1" : ""}`}>
        <span className="mono text-[15px]">{fmtUsdg(EXAMPLE.usdg)} USDG</span><span className="text-faint">+</span><span className="mono text-[15px]">{fmtEth(EXAMPLE.eth)} ETH</span>
      </div>
      <div className="mt-1 text-[13px] text-muted">to <span className="mono text-danger/90">{EXAMPLE.thief}</span> · signed with your stolen wallet key</div>
    </motion.div>
  );
}

export function ActionButton({ k, title, sub, tone, onClick, disabled, testId }: { k: string; title: string; sub: string; tone: "freeze" | "cancel" | "nothing"; onClick: () => void; disabled?: boolean; testId?: string }) {
  const cls = {
    freeze: "border-info/60 bg-info/10 hover:bg-info/[.16] hover:border-info text-ink",
    cancel: "border-line-strong bg-raised/60 hover:border-ink/40 hover:bg-raised text-ink",
    nothing: "border-dashed border-line-strong hover:border-ink/30 text-muted",
  }[tone];
  return (
    <button type="button" onClick={onClick} disabled={disabled} data-testid={testId}
      className={`group flex w-full flex-col items-start justify-between gap-1 rounded-[14px] border p-3 text-left sm:min-h-[76px] sm:p-3.5 transition duration-150 ease-[var(--ease-stone)] active:scale-[.99] disabled:cursor-not-allowed disabled:opacity-40 ${cls}`}>
      <span className="flex w-full items-center justify-between gap-2">
        <span className={`text-[15px] font-semibold leading-5 ${tone === "freeze" ? "text-info" : ""}`}>{title}</span>
        <span className="hidden sm:inline-flex"><Kbd>{k}</Kbd></span>
      </span>
      <span className="text-[12px] leading-4 text-muted">{sub}</span>
    </button>
  );
}

export const SWEEP_STEPS = [
  ["Recovery words loaded", "Your 24 words, typed on a clean device."],
  ["Sweep signed", `A one-time hash-based (WOTS+) signature, key 1 of ${params.safe.recoveryLeaves.toLocaleString("en-US")}. It names your backup address, so it can't be redirected.`],
  ["Every pending request cancelled", "All of them, in the same step."],
  ["Safe frozen", "Owner withdrawals are off. The stolen wallet key can't move anything."],
  ["Balances paid to your backup", "Everything goes to the fresh address the signature names."],
] as const;
export function SweepSteps({ step }: { step: number }) {
  const reduce = useReducedMotion();
  return (
    <ol className="space-y-2.5" data-testid="sim-sweep">
      {SWEEP_STEPS.map(([t, d], i) => {
        const done = step > i, active = step === i;
        return (
          <motion.li key={t} initial={reduce ? false : { opacity: 0, x: -6 }} animate={{ opacity: done || active ? 1 : 0.4, x: 0 }} transition={{ duration: reduce ? 0 : 0.3, delay: reduce ? 0 : i * 0.04, ease: EASE }}
            className="flex gap-3">
            <span className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 transition-colors ${done ? "border-info bg-info" : active ? "border-info" : "border-line-strong"}`}>
              {done && <svg viewBox="0 0 12 12" className="h-3 w-3 text-bg" aria-hidden><path d="M2.5 6.2l2.2 2.2 4.8-4.9" stroke="currentColor" strokeWidth="1.8" fill="none" /></svg>}
              {active && <span className={`h-2 w-2 rounded-full bg-info ${reduce ? "" : "animate-pulse"}`} />}
            </span>
            <div className="min-w-0">
              <div className={`text-[14px] font-semibold leading-5 ${done ? "" : "text-muted"}`}>{t}</div>
              <div className="text-[12px] leading-4 text-faint">{d}</div>
            </div>
          </motion.li>
        );
      })}
    </ol>
  );
}

const DOT: Record<LogItem["kind"], string> = { thief: "bg-danger", you: "bg-accent", blocked: "bg-warn", alert: "bg-line-strong", safe: "bg-info", lost: "bg-danger" };
const TAG: Record<LogItem["kind"], string> = { thief: "Thief", you: "You", blocked: "Blocked", alert: "Alert", safe: "Safe", lost: "Thief" };
export function EventLog({ items }: { items: LogItem[] }) {
  const reduce = useReducedMotion();
  if (!items.length) return <p className="text-[13px] text-faint">Events appear here as the attack plays out, with simulated time since the first request.</p>;
  return (
    <ol className="space-y-3" data-testid="sim-log">
      <AnimatePresence initial={false}>
        {items.map((e) => (
          <motion.li key={e.id} layout={!reduce} initial={reduce ? false : { opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3, ease: EASE }} className="flex gap-3">
            <span className={`mt-[7px] h-2 w-2 shrink-0 rounded-full ${DOT[e.kind]}`} />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-baseline gap-x-2">
                <span className={`text-[11px] font-semibold uppercase tracking-[.1em] ${e.kind === "blocked" ? "text-warn" : e.kind === "safe" ? "text-info" : e.kind === "thief" || e.kind === "lost" ? "text-danger" : "text-faint"}`}>{TAG[e.kind]}</span>
                <span className="mono-s text-faint">{tStamp(e.t)}</span>
              </div>
              <div className="text-[14px] leading-5">{e.title}</div>
              {e.detail && <div className="text-[12px] leading-4 text-faint">{e.detail}</div>}
            </div>
          </motion.li>
        ))}
      </AnimatePresence>
    </ol>
  );
}

export function SpeedChip({ label, fast }: { label: string; fast: boolean }) {
  return (
    <span className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-[12px] ${fast ? "border-warn/50 text-warn" : "border-line text-muted"}`} data-testid="sim-speed">
      <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" aria-hidden><path d="M2 4l5 4-5 4zM8 4l5 4-5 4z" fill="currentColor" /></svg>
      <span className="mono-s">{label}</span>
    </span>
  );
}
