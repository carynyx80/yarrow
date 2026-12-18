import { useEffect, useState } from "react";
import { dur } from "../lib/format";
export function CountdownRing({ start, end, size = 132, label }: { start: number; end: number; size?: number; label?: string }) {
  const [t, setT] = useState(Date.now() / 1000);
  useEffect(() => { const i = setInterval(() => setT(Date.now() / 1000), 1000); return () => clearInterval(i); }, []);
  const total = Math.max(end - start, 1), elapsed = Math.min(Math.max(t - start, 0), total), left = Math.max(end - t, 0);
  const frac = elapsed / total;
  const color = frac >= 0.9 ? "var(--danger)" : frac >= 0.5 ? "var(--warn)" : "var(--safe)";
  const r = size / 2 - 8, c = 2 * Math.PI * r;
  const announce = Math.floor(left / 600);
  return (
    <div className="relative" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} stroke="var(--line)" strokeWidth="4" fill="none" />
        <circle cx={size / 2} cy={size / 2} r={r} stroke={color} strokeWidth="4" fill="none" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - frac)} style={{ transition: "stroke-dashoffset 1s linear, stroke .4s" }} />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="mono text-[15px] font-medium" style={{ color }}>{left > 0 ? dur(left) : "Unlocked"}</span>
        {label && <span className="mono-s text-faint">{label}</span>}
      </div>
      <span className="sr-only" aria-live="polite">{left > 0 ? `About ${Math.ceil(announce * 10)} minutes left` : "Unlocked"}</span>
    </div>
  );
}
