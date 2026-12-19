// Compressed-time countdown ring for the attack replay.
import { dur } from "../../lib/format";

export type ClockMode = "idle" | "running" | "frozen" | "unlocked";

export function Clock({ total, elapsed, mode, size = 248 }: { total: number; elapsed: number; mode: ClockMode; size?: number }) {
  const frac = Math.min(Math.max(elapsed / total, 0), 1), left = Math.max(total - elapsed, 0);
  const color = mode === "frozen" ? "var(--info)" : mode === "unlocked" ? "var(--danger)" : mode === "idle" ? "var(--accent)" : frac >= 0.85 ? "var(--danger)" : frac >= 0.5 ? "var(--warn)" : "var(--safe)";
  const c = size / 2, r = c - 22, circ = 2 * Math.PI * r;
  const days = left > 86400 ? Math.floor(left / 86400) : 0, main = left >= 86400 && !days ? "24:00:00" : dur(left - days * 86400);
  const caption = mode === "frozen" ? "Frozen. Nothing can unlock." : mode === "unlocked" ? "Unlocked" : mode === "idle" ? "Delay before any withdrawal" : "until the thief can withdraw";
  return (
    <div className="relative mx-auto" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden className="block">
        {Array.from({ length: 60 }, (_, i) => {
          const a = (i / 60) * Math.PI * 2 - Math.PI / 2, major = i % 5 === 0, r1 = c - 9, r2 = c - (major ? 2 : 5);
          const passed = i / 60 < frac && mode !== "idle";
          return <line key={i} x1={c + Math.cos(a) * r1} y1={c + Math.sin(a) * r1} x2={c + Math.cos(a) * r2} y2={c + Math.sin(a) * r2}
            stroke={passed ? color : "var(--lineStrong)"} strokeOpacity={passed ? 0.9 : major ? 0.9 : 0.45} strokeWidth={major ? 1.6 : 1} />;
        })}
        <circle cx={c} cy={c} r={r} stroke="var(--line)" strokeWidth="5" fill="none" />
        <circle cx={c} cy={c} r={r} stroke={color} strokeWidth="5" fill="none" strokeLinecap="round"
          strokeDasharray={circ} strokeDashoffset={mode === "idle" ? 0 : circ * frac} transform={`rotate(-90 ${c} ${c})`}
          style={{ transition: "stroke .4s" }} />
        {mode !== "idle" && frac > 0 && frac < 1 && (() => { const a = -Math.PI / 2 + frac * Math.PI * 2; return <circle cx={c + Math.cos(a) * r} cy={c + Math.sin(a) * r} r="6" fill="var(--bg)" stroke={color} strokeWidth="2.5" />; })()}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        {days > 0 && <span className="mono text-[13px]" style={{ color }}>{days} day{days === 1 ? "" : "s"} +</span>}
        <span className="mono font-medium tracking-[-0.02em]" style={{ color, fontSize: Math.round(size * 0.13), lineHeight: 1.15 }} data-testid="sim-clock">{main}</span>
        <span className="mt-1 max-w-[70%] text-[12px] leading-4 text-faint">{caption}</span>
      </div>
    </div>
  );
}
