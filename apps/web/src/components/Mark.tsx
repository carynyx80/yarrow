// Yarrow mark: a flat-topped cluster of small florets on a single stem.
// Geometry is shared with the intro animation and the static SVGs in /public/brand.
export const STEM = { x: 32, top: 30, bottom: 59 };
export const BRANCH_FROM = { x: 32, y: 36 };
export const FLORETS: { x: number; y: number; r: number; o: number }[] = [
  { x: 12.2, y: 26.2, r: 5.3, o: 0.78 },
  { x: 21.8, y: 20.8, r: 5.8, o: 0.9 },
  { x: 32, y: 18.4, r: 6, o: 1 },
  { x: 42.2, y: 20.8, r: 5.8, o: 0.9 },
  { x: 51.8, y: 26.2, r: 5.3, o: 0.78 },
  { x: 17, y: 13.6, r: 4.1, o: 0.62 },
  { x: 27, y: 9.4, r: 4.3, o: 0.72 },
  { x: 37, y: 9.4, r: 4.3, o: 0.72 },
  { x: 47, y: 13.6, r: 4.1, o: 0.62 },
];
export const BRANCHES = FLORETS.slice(0, 5);
export const LEAF = "M32 51 C 27 48, 22 46.5, 16 47 M24.5 47.6 L22.4 44.2 M28.4 49.2 L27 45.6 M20.4 47.1 L17.8 44.4";

export function Mark({ size = 28, className = "" }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none" className={className} aria-hidden>
      <line x1={STEM.x} y1={STEM.top} x2={STEM.x} y2={STEM.bottom} stroke="var(--accent)" strokeWidth="3" strokeLinecap="round" />
      {BRANCHES.map((f, i) => <line key={i} x1={BRANCH_FROM.x} y1={BRANCH_FROM.y} x2={f.x} y2={f.y} stroke="var(--accent)" strokeWidth="2" strokeLinecap="round" opacity=".75" />)}
      <path d={LEAF} stroke="var(--accent)" strokeWidth="2.2" strokeLinecap="round" opacity=".7" />
      {FLORETS.map((f, i) => <circle key={i} cx={f.x} cy={f.y} r={f.r} fill="var(--accent)" fillOpacity={f.o} />)}
    </svg>
  );
}
