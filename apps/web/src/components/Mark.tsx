export function Mark({ size = 28, className = "" }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none" className={className} aria-hidden>
      <ellipse cx="32" cy="51" rx="21" ry="8" fill="var(--accent)" />
      <ellipse cx="32" cy="35.5" rx="15" ry="6.8" fill="var(--accent)" opacity=".85" />
      <ellipse cx="32" cy="21.5" rx="9.5" ry="5.5" fill="var(--accent)" opacity=".7" />
      <line x1="32" y1="14" x2="32" y2="58" stroke="var(--bg)" strokeWidth="1.4" />
    </svg>
  );
}
