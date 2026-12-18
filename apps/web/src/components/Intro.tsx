import { useEffect, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { brand } from "@pkg/shared/src/brand";
import { unlockAudio, play, isMuted } from "../lib/audio";

const STONES = [
  { cy: 156, rx: 64, ry: 22, delay: 1.0 },
  { cy: 112, rx: 46, ry: 18, delay: 1.45 },
  { cy: 76, rx: 30, ry: 14, delay: 1.9 },
];

export function Intro({ onDone }: { onDone: () => void }) {
  const reduce = useReducedMotion();
  const [ready, setReady] = useState(!!reduce);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    if (reduce) return;
    const t = setTimeout(() => setReady(true), 4400);
    const ticks = Array.from({ length: 12 }, (_, i) => setTimeout(() => play("tick"), 2400 + i * 80));
    return () => { clearTimeout(t); ticks.forEach(clearTimeout); };
  }, [reduce]);

  const finish = (enter: boolean) => {
    localStorage.setItem(brand.intro.rememberKey, "1");
    if (enter) { unlockAudio(); setTimeout(() => play("chime"), 30); }
    setLeaving(true);
    setTimeout(onDone, reduce ? 0 : 520);
  };
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") finish(false); };
    window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k);
  }); // eslint-disable-line react-hooks/exhaustive-deps

  const d = (s: number) => (reduce ? 0 : s);
  return (
    <motion.div className="grain fixed inset-0 z-[100] flex flex-col items-center justify-center overflow-hidden bg-bg"
      animate={{ opacity: leaving ? 0 : 1 }} transition={{ duration: 0.5 }} role="dialog" aria-label={`${brand.name} intro`}>
      <button onClick={() => finish(false)} className="absolute right-5 top-5 h-11 rounded-[10px] px-4 text-[13px] font-semibold text-muted hover:text-ink">Skip</button>
      <motion.div className="absolute left-0 right-0 top-1/2 mx-auto h-px bg-line-strong" initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ duration: d(1), ease: [0.2, 0.8, 0.2, 1] }} style={{ transformOrigin: "center", translateY: 64 }} />
      <motion.svg layoutId="brand-mark" width="260" height="220" viewBox="0 0 260 220" fill="none" className="relative" aria-hidden>
        <motion.circle cx="130" cy="112" r="100" stroke="var(--accent)" strokeWidth="1" strokeOpacity=".55"
          initial={{ pathLength: reduce ? 1 : 0 }} animate={{ pathLength: 1 }} transition={{ delay: d(2.4), duration: d(1), ease: "easeInOut" }}
          style={{ rotate: -90, transformOrigin: "130px 112px" }} />
        {Array.from({ length: 24 }, (_, i) => {
          const a = (i / 24) * Math.PI * 2, r1 = 106, r2 = i % 6 === 0 ? 116 : 111;
          return <motion.line key={i} x1={130 + Math.cos(a) * r1} y1={112 + Math.sin(a) * r1} x2={130 + Math.cos(a) * r2} y2={112 + Math.sin(a) * r2} stroke="var(--accent)" strokeOpacity=".5"
            initial={{ opacity: reduce ? 1 : 0 }} animate={{ opacity: 1 }} transition={{ delay: d(2.6 + i * 0.03) }} />;
        })}
        {STONES.map((s, i) => (
          <motion.ellipse key={i} cx="130" cy={s.cy} rx={s.rx} ry={s.ry} fill="var(--accent)" fillOpacity={1 - i * 0.15}
            initial={reduce ? false : { y: -260, opacity: 0 }} animate={{ y: [null, 2, 0], opacity: 1 }}
            transition={{ delay: d(s.delay), duration: d(0.42), times: [0, 0.85, 1], ease: [0.3, 0.0, 0.2, 1] }}
            onAnimationComplete={() => { if (!reduce && !isMuted()) play("thud"); }} />
        ))}
        <motion.line x1="130" y1="62" x2="130" y2="178" stroke="var(--bg)" strokeWidth="2" initial={{ opacity: reduce ? 1 : 0 }} animate={{ opacity: 1 }} transition={{ delay: d(2.3) }} />
      </motion.svg>
      <motion.h1 className="display-xl mt-8 text-center" initial={reduce ? false : { opacity: 0, y: 10, letterSpacing: "0.08em" }} animate={{ opacity: 1, y: 0, letterSpacing: "-0.01em" }} transition={{ delay: d(3.4), duration: d(1), ease: [0.2, 0.8, 0.2, 1] }}>
        {brand.name}
      </motion.h1>
      <motion.p className="body-l mt-3 px-6 text-center text-muted" initial={reduce ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: d(3.9), duration: d(0.5) }}>
        {brand.tagline}
      </motion.p>
      <motion.div className="mt-10 flex flex-col items-center gap-3" initial={{ opacity: 0, y: 8 }} animate={{ opacity: ready ? 1 : 0, y: ready ? 0 : 8 }} transition={{ duration: 0.4 }}>
        <motion.button onClick={() => finish(true)} disabled={!ready}
          animate={reduce ? undefined : { boxShadow: ["0 0 0 0 rgba(201,185,154,0)", "0 0 0 8px rgba(201,185,154,.08)", "0 0 0 0 rgba(201,185,154,0)"] }}
          transition={{ duration: 2.4, repeat: Infinity }}
          className="h-13 rounded-[10px] border border-accent px-8 text-[15px] font-semibold text-accent hover:bg-accent/10">Enter App</motion.button>
        <span className="label text-faint">Sound plays after you enter</span>
      </motion.div>
    </motion.div>
  );
}
