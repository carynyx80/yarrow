// The Safe, your backup address and the thief's address, with funds flowing to whichever wins.
import { useEffect, useRef, useState } from "react";
import { motion, useReducedMotion, AnimatePresence } from "motion/react";
import { EXAMPLE, fmtEth, fmtUsdg, type Scene } from "./engine";

const A = "var(--accent)", L = "var(--line)", LS = "var(--lineStrong)", S = "var(--surface)", R = "var(--raised)", BG = "var(--bg)",
  T = "var(--text)", M = "var(--textMuted)", F = "var(--textFaint)", SAFE = "var(--safe)", D = "var(--danger)", I = "var(--info)";
const ui = { fontFamily: "var(--font-ui)" } as const, mono = { fontFamily: "var(--font-mono)" } as const;

/** Tween 1 → 0 when `on` flips true. Instant under reduced motion. */
function useDrain(on: boolean, reduce: boolean, ms = 1500) {
  const [v, setV] = useState(1);
  const raf = useRef(0);
  useEffect(() => {
    if (!on) { setV(1); return; }
    if (reduce) { setV(0); return; }
    const t0 = performance.now();
    const f = (n: number) => { const p = Math.min((n - t0) / ms, 1); setV(1 - (1 - Math.pow(1 - p, 3))); if (p < 1) raf.current = requestAnimationFrame(f); };
    raf.current = requestAnimationFrame(f);
    return () => cancelAnimationFrame(raf.current);
  }, [on, reduce, ms]);
  return v;
}
// quadratic bezier samples for particles
const bez = (p0: number[], p1: number[], p2: number[], n = 14) => Array.from({ length: n }, (_, i) => {
  const t = i / (n - 1), u = 1 - t; return [u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0], u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1]];
});
const FROM = [180, 150], TO_BACKUP = [82, 204], TO_THIEF = [278, 204];
const C_BACKUP = [110, 170], C_THIEF = [250, 170];
const PATH_B = `M${FROM} Q${C_BACKUP} ${TO_BACKUP}`, PATH_T = `M${FROM} Q${C_THIEF} ${TO_THIEF}`;

export function SafeScene({ scene, delayLabel }: { scene: Scene; delayLabel: string }) {
  const reduce = !!useReducedMotion();
  const leaving = scene === "swept" || scene === "drained";
  const v = useDrain(leaving, reduce);
  const attack = scene === "attack", frozen = scene === "frozen" || scene === "swept";
  const safeStroke = attack ? D : frozen ? I : scene === "drained" ? LS : A;
  const pill = { normal: ["Normal", SAFE], attack: ["Pending", D], frozen: ["Frozen", I], swept: ["Frozen", I], drained: ["Emptied", D] }[scene];
  const pts = scene === "swept" ? bez(FROM, C_BACKUP, TO_BACKUP) : scene === "drained" ? bez(FROM, C_THIEF, TO_THIEF) : null;
  const got = 1 - v;

  return (
    <svg viewBox="0 0 360 280" className="block h-auto w-full" role="img" fill="none"
      aria-label={`Example Safe, ${pill[0]}. Balance ${fmtUsdg(EXAMPLE.usdg * v)} USDG and ${fmtEth(EXAMPLE.eth * v)} ETH.`}>
      <defs>
        <pattern id="sim-frost" width="14" height="14" patternUnits="userSpaceOnUse" patternTransform="rotate(30)">
          <path d="M0 7 H14 M7 0 V14" stroke={I} strokeOpacity=".09" strokeWidth="1" />
        </pattern>
        <radialGradient id="sim-glow" cx="50%" cy="50%" r="50%"><stop offset="0" stopColor={D} stopOpacity=".35" /><stop offset="1" stopColor={D} stopOpacity="0" /></radialGradient>
      </defs>

      {/* flow paths */}
      <path d={PATH_B} stroke={scene === "swept" ? I : LS} strokeOpacity={scene === "swept" ? 0.9 : 0.6} strokeDasharray="3 5" strokeWidth="1.5" />
      <path d={PATH_T} stroke={attack || scene === "drained" ? D : LS} strokeOpacity={attack || scene === "drained" ? 0.9 : 0.6} strokeDasharray="3 5" strokeWidth="1.5" />

      {/* attack glow */}
      {attack && (reduce
        ? <ellipse cx="180" cy="82" rx="130" ry="90" fill="url(#sim-glow)" opacity=".5" />
        : <motion.ellipse cx="180" cy="82" rx="130" ry="90" fill="url(#sim-glow)" initial={{ opacity: 0.25 }} animate={{ opacity: [0.25, 0.6, 0.25] }} transition={{ duration: 2.4, repeat: Infinity, ease: "easeInOut" }} />)}

      {/* safe */}
      <g>
        <rect x="92" y="14" width="176" height="136" rx="16" fill={S} stroke={safeStroke} strokeWidth={attack || frozen ? 1.6 : 1} style={{ transition: "stroke .4s" }} />
        <text x="110" y="40" fill={F} fontSize="10" fontWeight="700" letterSpacing="1.4" style={ui}>SAFE</text>
        <circle cx={250 - pill[0].length * 5.6 - 10} cy="36" r="3.5" fill={pill[1]} />
        <text x="250" y="40" fill={pill[1]} fontSize="10" fontWeight="600" textAnchor="end" style={ui}>{pill[0]}</text>
        <text x="110" y="76" fill={scene === "drained" ? F : T} fontSize="20" style={mono}>{fmtUsdg(EXAMPLE.usdg * v)}</text>
        <text x="250" y="76" fill={F} fontSize="11" textAnchor="end" style={mono}>USDG</text>
        <text x="110" y="102" fill={scene === "drained" ? F : T} fontSize="15" style={mono}>{fmtEth(EXAMPLE.eth * v)}</text>
        <text x="250" y="102" fill={F} fontSize="11" textAnchor="end" style={mono}>ETH</text>
        <line x1="110" y1="116" x2="250" y2="116" stroke={L} />
        <text x="110" y="135" fill={M} fontSize="11" style={ui}>Delay {delayLabel}</text>
      </g>

      {/* frost */}
      <AnimatePresence>
        {frozen && (
          <motion.g key="frost" initial={reduce ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.5 }}>
            <rect x="92" y="14" width="176" height="136" rx="16" fill="url(#sim-frost)" />
            {[["M92 40 L118 52 L112 70", 0], ["M268 30 L246 46 L252 64 L238 74", 0.08], ["M268 128 L244 120 L236 140", 0.16], ["M100 150 L118 132 L136 138", 0.12]].map(([d, dl]) => (
              <motion.path key={d as string} d={d as string} stroke={I} strokeOpacity=".7" strokeWidth="1.2" strokeLinecap="round"
                initial={reduce ? false : { pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.5, delay: dl as number, ease: [0.2, 0.8, 0.2, 1] }} />
            ))}
          </motion.g>
        )}
      </AnimatePresence>

      {/* destinations */}
      <g>
        <rect x="12" y="204" width="146" height="64" rx="12" fill={scene === "swept" ? R : S} stroke={scene === "swept" ? I : L} />
        <text x="26" y="226" fill={F} fontSize="10" fontWeight="700" letterSpacing="1.4" style={ui}>YOUR BACKUP</text>
        <text x="26" y="244" fill={scene === "swept" ? T : F} fontSize="12" style={mono}>{scene === "swept" ? `${fmtUsdg(EXAMPLE.usdg * got)} USDG` : EXAMPLE.backup}</text>
        <text x="26" y="259" fill={scene === "swept" ? M : F} fontSize="11" style={mono}>{scene === "swept" ? `${fmtEth(EXAMPLE.eth * got)} ETH` : "fresh address"}</text>
      </g>
      <g>
        <rect x="202" y="204" width="146" height="64" rx="12" fill={scene === "drained" ? R : S} stroke={attack || scene === "drained" ? D : L} strokeOpacity={attack ? 0.6 : 1} />
        <text x="216" y="226" fill={attack || scene === "drained" ? D : F} fontSize="10" fontWeight="700" letterSpacing="1.4" style={ui}>THIEF</text>
        <text x="216" y="244" fill={scene === "drained" ? T : F} fontSize="12" style={mono}>{scene === "drained" ? `${fmtUsdg(EXAMPLE.usdg * got)} USDG` : EXAMPLE.thief}</text>
        <text x="216" y="259" fill={scene === "drained" ? M : F} fontSize="11" style={mono}>{scene === "drained" ? `${fmtEth(EXAMPLE.eth * got)} ETH` : frozen ? "locked out" : "not your address"}</text>
      </g>
      <circle cx={FROM[0]} cy={FROM[1]} r="3" fill={BG} stroke={safeStroke} />

      {/* particles */}
      {pts && !reduce && Array.from({ length: 9 }, (_, i) => (
        <motion.circle key={`${scene}-${i}`} r={i % 3 === 0 ? 3.2 : 2.2} fill={scene === "swept" ? I : D}
          initial={{ cx: pts[0][0], cy: pts[0][1], opacity: 0 }}
          animate={{ cx: pts.map((p) => p[0]), cy: pts.map((p) => p[1]), opacity: [0, 1, 1, 0] }}
          transition={{ duration: 0.9, delay: i * 0.1, ease: [0.4, 0, 0.2, 1] }} />
      ))}
    </svg>
  );
}
