// Attack replay engine. Pure front-end state machine; nothing here touches the API, keys or funds.
// Mechanics mirror the real Safe (apps/api/src/safe.ts): requests unlock after the delay, the owner key can cancel,
// the recovery key sweeps (cancels every pending request, freezes, pays out to the address it signed),
// shortening the delay waits max(48h, current delay), an owner change waits the full delay, and
// alerts fire on request plus reminders at 50% and 90% of the delay.
import { useCallback, useEffect, useReducer, useRef } from "react";
import { params } from "@pkg/shared/src/params";
import { play, unlockAudio } from "../../lib/audio";
import { dur, humanDelay } from "../../lib/format";

const S = params.safe;
export const DELAYS = [
  { s: S.minDelay, label: "1 hour", note: "Shortest allowed", real: 24, unit: 3600, unitLabel: "1 hour" },
  { s: S.defaultDelay, label: "24 hours", note: "Default", real: 36, unit: 3600, unitLabel: "1 hour" },
  { s: S.maxDelay, label: "7 days", note: "Longest allowed", real: 42, unit: 86400, unitLabel: "1 day" },
] as const;
export const FAST = 10;
export const EXAMPLE = { usdg: 12_480, eth: 1.2, thief: "0x7a3f…c41e", backup: "0x2b9e…10af" };
export const fmtUsdg = (n: number) => n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const fmtEth = (n: number) => n.toFixed(2);

export type Phase = "setup" | "breach" | "live" | "regap" | "sweeping" | "draining" | "won" | "lost";
export type Scene = "normal" | "attack" | "frozen" | "swept" | "drained";
export type ReqStatus = "waiting" | "cancelled" | "executed" | "swept";
export type LogKind = "thief" | "you" | "blocked" | "alert" | "safe" | "lost";
export interface LogItem { id: number; t: number; kind: LogKind; title: string; detail?: string }
export interface Toast { id: number; title: string; body: string; tone: "danger" | "warn" | "safe" }
export interface Sim {
  delayIdx: number; phase: Phase; scene: Scene;
  elapsed: number; simTotal: number; reqNo: number; reqStatus: ReqStatus; reqShown: boolean;
  cancels: number; fast: boolean; sweepStep: number; reactionMs: number | null; best: number | null; newBest: boolean;
  log: LogItem[]; toasts: Toast[]; fired: Set<string>; lostBy: "nothing" | "cancel" | null;
}

const BEST_KEY = "yarrow.sim.bestReactionMs";
const readBest = () => { const v = Number(localStorage.getItem(BEST_KEY)); return Number.isFinite(v) && v > 0 ? v : null; };
const fresh = (delayIdx: number): Sim => ({
  delayIdx, phase: "setup", scene: "normal", elapsed: 0, simTotal: 0, reqNo: 1, reqStatus: "waiting", reqShown: false,
  cancels: 0, fast: false, sweepStep: 0, reactionMs: null, best: readBest(), newBest: false, log: [], toasts: [], fired: new Set(), lostBy: null,
});

export const speedLabel = (delayIdx: number, fast: boolean) => {
  const d = DELAYS[delayIdx], secs = (d.unit / (d.s / d.real)) / (fast ? FAST : 1);
  return `${d.unitLabel} = ${Number(secs.toFixed(2))} s`;
};
export const tStamp = (t: number) => `T+${dur(Math.max(t, 0.5))}`;

export function useAttack() {
  const st = useRef<Sim>(fresh(1));
  const [, bump] = useReducer((x: number) => x + 1, 0);
  const timers = useRef<number[]>([]);
  const alertAt = useRef(0);
  const ids = useRef(1);
  const tickAcc = useRef(0);

  const later = useCallback((ms: number, fn: () => void) => { timers.current.push(window.setTimeout(fn, ms)); }, []);
  const clearTimers = () => { timers.current.forEach(clearTimeout); timers.current = []; };
  const log = (kind: LogKind, title: string, detail?: string) => {
    const s = st.current; s.log = [{ id: ids.current++, t: s.simTotal, kind, title, detail }, ...s.log];
  };
  const toast = (title: string, body: string, tone: Toast["tone"] = "danger") => {
    const s = st.current, id = ids.current++;
    s.toasts = [...s.toasts.slice(-1), { id, title, body, tone }];
    later(4800, () => { st.current.toasts = st.current.toasts.filter((t) => t.id !== id); bump(); });
  };
  const delay = () => DELAYS[st.current.delayIdx].s;
  const amount = `${fmtUsdg(EXAMPLE.usdg)} USDG + ${fmtEth(EXAMPLE.eth)} ETH`;

  const raiseRequest = (first: boolean) => {
    const s = st.current;
    s.reqShown = true; s.reqStatus = "waiting"; s.elapsed = 0; s.scene = "attack"; s.fast = false;
    play("requested");
    log("thief", first ? "Withdrawal requested with your wallet key" : `Thief re-requested (request #${s.reqNo})`,
      first ? `${amount} to ${EXAMPLE.thief}` : "Same stolen key, same destination. The delay starts over.");
    bump();
    later(first ? 700 : 450, () => {
      play("alarm"); alertAt.current = performance.now();
      toast(first ? "Withdrawal requested from your Safe" : "New withdrawal requested from your Safe", `${amount} to ${EXAMPLE.thief}. Unlocks in ${humanDelay(delay())}.`);
      log("alert", "Alert sent to your app and webhook");
      st.current.phase = "live"; bump();
    });
  };

  const start = useCallback(() => {
    unlockAudio(); clearTimers();
    const idx = st.current.delayIdx;
    st.current = { ...fresh(idx), phase: "breach" };
    play("breach"); bump();
    later(1500, () => raiseRequest(true));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toSetup = useCallback(() => { clearTimers(); st.current = fresh(st.current.delayIdx); bump(); }, []);
  const setDelay = useCallback((i: number) => { if (st.current.phase === "setup" || st.current.phase === "won" || st.current.phase === "lost") { st.current.delayIdx = i; bump(); } }, []);

  const cancel = useCallback(() => {
    const s = st.current;
    if (s.phase !== "live" || s.reqStatus !== "waiting") return;
    s.phase = "regap"; s.reqStatus = "cancelled"; s.cancels++; s.fast = false;
    play("cancel");
    log("you", `You cancelled request #${s.reqNo}`, "Signed with your wallet key. The thief holds the same key.");
    bump();
    later(1500, () => { st.current.reqNo++; raiseRequest(false); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const freeze = useCallback(() => {
    const s = st.current;
    if (s.phase !== "live" && s.phase !== "regap") return;
    clearTimers();
    s.toasts = [];
    s.reactionMs = Math.max(0, performance.now() - alertAt.current);
    s.phase = "sweeping"; s.sweepStep = 0; s.fast = false;
    log("you", "You started Freeze & sweep", "From a clean device, with your recovery words.");
    bump();
    const steps: [number, () => void][] = [
      [250, () => { st.current.sweepStep = 1; play("step"); }],
      [900, () => { st.current.sweepStep = 2; play("proved"); }],
      [1550, () => { const x = st.current; x.sweepStep = 3; if (x.reqStatus === "waiting") x.reqStatus = "swept"; play("cancel"); log("safe", "Every pending request cancelled"); }],
      [2150, () => { const x = st.current; x.sweepStep = 4; x.scene = "frozen"; play("crackle"); log("safe", "Safe frozen", "Owner withdrawals are off. The stolen wallet key can no longer move funds."); }],
      [2900, () => { const x = st.current; x.sweepStep = 5; x.scene = "swept"; play("whoosh"); log("safe", "Balances paid to your backup address", `${amount} to ${EXAMPLE.backup}`); }],
      [4300, () => { play("blocked"); log("blocked", "Thief tries a new withdrawal: refused", "This Safe is frozen."); }],
      [5100, () => {
        const x = st.current; x.phase = "won"; play("win");
        if (x.reactionMs != null && (x.best == null || x.reactionMs < x.best)) { x.newBest = true; x.best = x.reactionMs; localStorage.setItem(BEST_KEY, String(Math.round(x.reactionMs))); }
      }],
    ];
    steps.forEach(([ms, fn]) => later(ms, () => { fn(); bump(); }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const doNothing = useCallback(() => {
    const s = st.current;
    if (s.phase !== "live" || s.fast) return;
    s.fast = true; log("you", "You chose to do nothing", `Fast-forwarding ×${FAST}.`); bump();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const beginDrain = () => {
    const s = st.current;
    s.phase = "draining"; s.reqStatus = "executed"; s.scene = "drained"; s.fast = false; s.toasts = [];
    s.lostBy = s.cancels > 0 ? "cancel" : "nothing";
    play("drain");
    log("lost", "Delay ended. The thief executed the withdrawal", `${amount} sent to ${EXAMPLE.thief}.`);
    bump();
    later(2600, () => { st.current.phase = "lost"; bump(); });
  };

  // escalation and reminder beats, keyed by fraction of the current request's delay
  const beats = (frac: number) => {
    const s = st.current, d = delay(), f = s.fired;
    const once = (k: string, at: number, fn: () => void) => { if (frac >= at && !f.has(k)) { f.add(k); fn(); } };
    once("e1", 0.22, () => {
      play("blocked");
      if (d <= S.minDelay) log("blocked", "Thief tries to shorten the delay: refused", "1 hour is already the minimum, and a change never touches a request that is already waiting.");
      else log("blocked", "Thief proposes a 1-hour delay: queued, not applied", `Shortening waits at least ${S.delayDecreaseWait / 3600} hours (or the current delay, if longer), and never touches a request that is already waiting.`);
    });
    once(`r50-${s.reqNo}`, 0.5, () => { play("reminder"); toast("Reminder: withdrawal still pending", `Half the delay has passed. Unlocks in ${dur(d - s.elapsed)}.`, "warn"); log("alert", "Reminder: half the delay has passed"); });
    once("e2", 0.6, () => { play("blocked"); log("blocked", "Thief proposes a new owner address: queued, not applied", "An owner change waits out the full delay. A sweep cancels it."); });
    once("e3", 0.78, () => { play("blocked"); log("blocked", "Thief tries to replace your recovery key: refused", "Rotating the recovery key needs a signature from the recovery key itself."); });
    once(`r90-${s.reqNo}`, 0.9, () => { play("reminder"); toast("Final reminder: withdrawal unlocks soon", `Unlocks in ${dur(d - s.elapsed)}. Act now.`, "danger"); log("alert", "Final reminder: 90% of the delay has passed"); });
  };

  useEffect(() => {
    let raf = 0, last = performance.now(), paint = 0;
    const frame = (now: number) => {
      const s = st.current, dt = Math.min((now - last) / 1000, 0.1); last = now;
      if (s.phase === "live") {
        const d = delay(), rate = (d / DELAYS[s.delayIdx].real) * (s.fast ? FAST : 1);
        s.elapsed = Math.min(d, s.elapsed + dt * rate); s.simTotal += dt * rate;
        const frac = s.elapsed / d, late = frac > 0.85;
        tickAcc.current += dt;
        if (tickAcc.current >= (s.fast ? 0.35 : late ? 0.8 : 1)) { tickAcc.current = 0; play(late ? "heartbeat" : "tick"); }
        beats(frac);
        if (s.elapsed >= d) beginDrain();
        else if (now - paint > 32) { paint = now; bump(); }
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); clearTimers(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return { s: st.current, start, toSetup, setDelay, cancel, freeze, doNothing };
}
