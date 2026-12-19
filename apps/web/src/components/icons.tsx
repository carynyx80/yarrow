// Hairline icon set drawn for this app (1.5px strokes, 24px grid).
const P = { fill: "none", stroke: "currentColor", strokeWidth: 1.5, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
const I = ({ d, className = "h-5 w-5" }: { d: string; className?: string }) => <svg viewBox="0 0 24 24" className={className} aria-hidden {...P}><path d={d} /></svg>;
export const Icon = {
  agents: (c?: string) => <I className={c} d="M12 3l2.2 4.5L19 8.2l-3.5 3.4.8 4.9L12 14.2l-4.3 2.3.8-4.9L5 8.2l4.8-.7zM5 20h14" />,
  home: (c?: string) => <I className={c} d="M4 11.5 12 5l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5h-5v5H5a1 1 0 0 1-1-1z" />,
  safe: (c?: string) => <I className={c} d="M4 5h16v14H4zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM12 9v-1M12 16v-1M15 12h1M8 12h1M4 19v1.5M20 19v1.5" />,
  cash: (c?: string) => <I className={c} d="M3 7h18v10H3zM12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM6 10v4M18 10v4" />,
  receive: (c?: string) => <I className={c} d="M12 4v11M7 10l5 5 5-5M5 19h14" />,
  send: (c?: string) => <I className={c} d="M12 20V9M7 14l5-5 5 5M5 5h14" />,
  sim: (c?: string) => <I className={c} d="M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 8v4l3 2" />,
  proof: (c?: string) => <I className={c} d="M12 3 5 6v5c0 4.5 3 8 7 10 4-2 7-5.5 7-10V6zM9 12l2 2 4-4" />,
  docs: (c?: string) => <I className={c} d="M6 3h9l4 4v14H6zM14 3v5h5M9 12h7M9 16h7" />,
  settings: (c?: string) => <I className={c} d="M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM19 12l2-1-1-3-2 .2-1.3-1.3.2-2-3-1-1 2h-1.8l-1-2-3 1 .2 2L6.9 7.2 5 7 4 10l2 1v1.8L4 14l1 3 2-.2 1.3 1.3-.2 2 3 1 1-2h1.8l1 2 3-1-.2-2 1.3-1.3 2 .2 1-3-2-1z" />,
  more: (c?: string) => <I className={c} d="M5 12h.01M12 12h.01M19 12h.01" />,
  lock: (c?: string) => <I className={c} d="M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3" />,
  unlock: (c?: string) => <I className={c} d="M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 6.8-1.2" />,
  sound: (c?: string) => <I className={c} d="M4 10v4h4l5 4V6L8 10zM16 9.5a3.5 3.5 0 0 1 0 5M18.5 7a7 7 0 0 1 0 10" />,
  mute: (c?: string) => <I className={c} d="M4 10v4h4l5 4V6L8 10zM17 10l4 4M21 10l-4 4" />,
  sun: (c?: string) => <I className={c} d="M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />,
  moon: (c?: string) => <I className={c} d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z" />,
  rail: (c?: string) => <I className={c} d="M4 5h16v14H4zM9 5v14" />,
};
