// Act 1: pick a delay and start the attack.
import { motion, useReducedMotion } from "motion/react";
import { Button } from "../ui";
import { params } from "@pkg/shared/src/params";
import { DELAYS, speedLabel } from "./engine";
import { Kbd } from "./Pieces";

export function Setup({ delayIdx, setDelay, onStart, best }: { delayIdx: number; setDelay: (i: number) => void; onStart: () => void; best: number | null }) {
  const reduce = useReducedMotion();
  return (
    <motion.div initial={reduce ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, ease: [0.2, 0.8, 0.2, 1] }} data-testid="sim-setup">
      <div className="eyebrow">Step 1 · Your Safe's delay</div>
      <p className="mt-2 text-[14px] text-muted">Every owner withdrawal waits this long before it can execute. Real Safes allow {DELAYS[0].label} to {DELAYS[2].label}.</p>
      <div role="radiogroup" aria-label="Withdrawal delay" className="mt-4 grid grid-cols-3 gap-2">
        {DELAYS.map((d, i) => {
          const on = i === delayIdx;
          return (
            <button key={d.s} role="radio" aria-checked={on} onClick={() => setDelay(i)} data-testid={`sim-delay-${i}`}
              className={`relative rounded-[12px] border p-3 text-left transition duration-150 ease-[var(--ease-stone)] ${on ? "border-accent bg-accent/[.07]" : "border-line hover:border-line-strong"}`}>
              <span className="flex items-center justify-between gap-1">
                <span className={`text-[15px] font-semibold leading-5 ${on ? "text-accent" : ""}`}>{d.label}</span>
                <span className="hidden sm:inline-flex"><Kbd>{i + 1}</Kbd></span>
              </span>
              <span className="mt-1 block text-[12px] leading-4 text-faint">{d.note}</span>
            </button>
          );
        })}
      </div>
      <div className="mt-3 text-[12px] text-faint">The clock runs fast: <span className="mono-s text-muted">{speedLabel(delayIdx, false)}</span>.</div>

      <div className="mt-6 rounded-[12px] border border-line bg-raised/40 p-4">
        <div className="eyebrow">Step 2 · What happens next</div>
        <p className="mt-2 text-[14px] text-muted">Someone has your wallet key and requests a full withdrawal. You get the alert. Race the clock: cancel the request, freeze and sweep with your recovery words, or do nothing.</p>
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <Button size="lg" onClick={onStart} data-testid="sim-start">Start the attack</Button>
        <span className="hidden items-center gap-1.5 text-[12px] text-faint sm:inline-flex">or press <Kbd>Enter</Kbd></span>
        {best != null && <span className="ml-auto text-[12px] text-faint">Your best reaction: <span className="mono-s text-muted">{(best / 1000).toFixed(1)} s</span></span>}
      </div>
      <p className="mt-5 text-[12px] text-faint">Runs entirely in your browser. No keys, no funds, no network calls. Shortening a real delay waits at least {params.safe.delayDecreaseWait / 3600} hours.</p>
    </motion.div>
  );
}
