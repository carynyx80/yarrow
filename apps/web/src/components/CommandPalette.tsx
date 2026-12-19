import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { brand } from "@pkg/shared/src/brand";
import { Mark } from "./Mark";

// A launcher-style command list. Used as the homepage centrepiece and as a global ⌘K palette.
type Cmd = { id: string; title: string; sub: string; group: "Suggestions" | "Private Cash" | "Safe" | "Learn" | "Yarrow"; to: string; ext?: boolean; icon: keyof typeof GLYPH; tint: string; kind: string; keys?: string[] };

const GLYPH = {
  app: "M4 5h16v14H4zM4 9h16",
  down: "M12 4v12m0 0l-5-5m5 5l5-5M5 20h14",
  send: "M4 12l16-8-6 16-2.5-6.5L4 12z",
  link: "M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1",
  note: "M6 3h9l3 3v15H6zM9 11h6M9 15h6",
  safe: "M4 5h16v15H4zM12 10v4M9 12a3 3 0 1 0 6 0 3 3 0 1 0-6 0",
  plus: "M12 5v14M5 12h14",
  snow: "M12 3v18M4.2 7.5l15.6 9M4.2 16.5l15.6-9",
  bolt: "M13 3L5 14h6l-1 7 8-11h-6l1-7z",
  scale: "M12 4v16M5 8h14M5 8l-3 6h6zM19 8l-3 6h6z",
  book: "M5 4h10a4 4 0 0 1 4 4v12H9a4 4 0 0 1-4-4zM5 16a4 4 0 0 1 4-4h10",
  shield: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z",
  gear: "M12 9a3 3 0 1 0 0 6 3 3 0 1 0 0-6M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2",
  x: "M5 4l14 16M19 4L5 20",
  gh: "M9 19c-4 1.5-4-2-6-2.5M15 21v-3.5c0-1 .1-1.4-.5-2 2.8-.3 5.5-1.4 5.5-6a4.6 4.6 0 0 0-1.3-3.2 4.2 4.2 0 0 0-.1-3.2s-1.1-.3-3.5 1.3a12 12 0 0 0-6.2 0C6.5 2.8 5.4 3.1 5.4 3.1a4.2 4.2 0 0 0-.1 3.2A4.6 4.6 0 0 0 4 9.5c0 4.6 2.7 5.7 5.5 6-.6.6-.6 1.2-.5 2V21",
} as const;

const CMDS: Cmd[] = [
  { id: "open", title: "Open the app", sub: brand.name, group: "Suggestions", to: "/app", icon: "app", tint: "#FF6363", kind: "Command", keys: ["↵"] },
  { id: "send", title: "Send privately", sub: "Private Cash", group: "Suggestions", to: "/cash/send", icon: "send", tint: "#56C2FF", kind: "Command" },
  { id: "safe-new", title: "Create a Safe", sub: "Safe", group: "Suggestions", to: "/safe/new", icon: "plus", tint: "#59D499", kind: "Command" },
  { id: "sim", title: "Attack simulator", sub: "Try stopping a thief", group: "Suggestions", to: "/simulator", icon: "bolt", tint: "#FFC531", kind: "Command" },
  { id: "deposit", title: "Deposit", sub: "Private Cash", group: "Private Cash", to: "/cash/deposit", icon: "down", tint: "#56C2FF", kind: "Command" },
  { id: "receive", title: "Create a payment link", sub: "Private Cash", group: "Private Cash", to: "/cash/receive", icon: "link", tint: "#B48CFF", kind: "Command" },
  { id: "notes", title: "My private notes", sub: "Private Cash", group: "Private Cash", to: "/cash/notes", icon: "note", tint: "#8E8E93", kind: "Command" },
  { id: "safes", title: "My Safes", sub: "Safe", group: "Safe", to: "/safe", icon: "safe", tint: "#59D499", kind: "Command" },
  { id: "freeze", title: "Freeze and sweep", sub: "Open a Safe, then use your recovery words", group: "Safe", to: "/safe", icon: "snow", tint: "#56C2FF", kind: "Command" },
  { id: "proof", title: "Proof of reserves", sub: "Live", group: "Learn", to: "/proof", icon: "scale", tint: "#FF6363", kind: "Page" },
  { id: "how", title: "How it works", sub: "Guide", group: "Learn", to: "/how-it-works", icon: "book", tint: "#FF9F43", kind: "Page" },
  { id: "trust", title: "Trust model", sub: "Docs", group: "Learn", to: "/docs/trust", icon: "shield", tint: "#8E8E93", kind: "Page" },
  { id: "settings", title: "Settings", sub: brand.name, group: "Yarrow", to: "/settings", icon: "gear", tint: "#8E8E93", kind: "Command" },
  { id: "x", title: "Follow on X", sub: "x.com/yarrowink", group: "Yarrow", to: brand.socials.x, ext: true, icon: "x", tint: "#2C2C30", kind: "Link" },
  { id: "gh", title: "Source on GitHub", sub: "Open source", group: "Yarrow", to: brand.socials.github, ext: true, icon: "gh", tint: "#2C2C30", kind: "Link" },
];

export function CmdIcon({ icon, tint, size = 22 }: { icon: keyof typeof GLYPH; tint: string; size?: number }) {
  return (
    <span className="inline-flex shrink-0 items-center justify-center rounded-[6px]" style={{ width: size, height: size, background: `linear-gradient(160deg, ${tint}, color-mix(in oklab, ${tint} 70%, black))`, boxShadow: "0 1px 0 rgba(255,255,255,.3) inset" }}>
      <svg width={size * 0.62} height={size * 0.62} viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={GLYPH[icon]} /></svg>
    </span>
  );
}

/** The launcher window. `autoFocus` false keeps the homepage from stealing focus on load. */
export function Launcher({ onDone, autoFocus = true, className = "" }: { onDone?: () => void; autoFocus?: boolean; className?: string }) {
  const nav = useNavigate();
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const items = useMemo(() => {
    const t = q.trim().toLowerCase();
    return t ? CMDS.filter((c) => `${c.title} ${c.sub} ${c.group}`.toLowerCase().includes(t)) : CMDS;
  }, [q]);
  useEffect(() => { setSel(0); }, [q]);
  useEffect(() => { if (autoFocus) input.current?.focus(); }, [autoFocus]);
  useEffect(() => { list.current?.querySelector(`[data-i="${sel}"]`)?.scrollIntoView({ block: "nearest" }); }, [sel]);
  const run = (c?: Cmd) => {
    if (!c) return;
    onDone?.();
    if (c.ext) window.open(c.to, "_blank", "noopener,noreferrer"); else nav(c.to);
  };
  const groups = items.reduce<Record<string, { c: Cmd; i: number }[]>>((g, c, i) => ((g[c.group] ??= []).push({ c, i }), g), {});
  const cur = items[sel];
  return (
    <div className={`glass overflow-hidden rounded-[16px] text-left ${className}`} role="dialog" aria-label={`${brand.name} commands`}
      onKeyDown={(e) => {
        if (e.key === "ArrowDown") { e.preventDefault(); setSel((s) => Math.min(items.length - 1, s + 1)); }
        else if (e.key === "ArrowUp") { e.preventDefault(); setSel((s) => Math.max(0, s - 1)); }
        else if (e.key === "Enter") { e.preventDefault(); run(cur); }
      }}>
      <div className="flex h-14 items-center gap-3 border-b border-ink/[.07] px-4">
        <input ref={input} value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Search ${brand.name}`}
          aria-label="Search commands" aria-controls="cmd-list" aria-activedescendant={cur ? `cmd-${cur.id}` : undefined}
          className="h-full min-w-0 flex-1 bg-transparent text-[16px] text-ink outline-none placeholder:text-faint focus-visible:outline-none" />
        <span className="hidden text-[12px] text-faint sm:inline">{items.length} results</span>
      </div>
      <div ref={list} id="cmd-list" role="listbox" className="max-h-[340px] overflow-y-auto p-2">
        {Object.entries(groups).map(([g, rows]) => (
          <div key={g} className="mb-1">
            <div className="px-2 pb-1 pt-2 text-[12px] font-medium text-faint">{g}</div>
            {rows.map(({ c, i }) => (
              <button key={c.id} id={`cmd-${c.id}`} data-i={i} role="option" aria-selected={i === sel} onMouseMove={() => setSel(i)} onClick={() => run(c)}
                className={`flex h-11 w-full items-center gap-3 rounded-[10px] px-2 text-left transition-colors ${i === sel ? "bg-ink/[.08]" : ""}`}>
                <CmdIcon icon={c.icon} tint={c.tint} />
                <span className="truncate text-[14px] font-medium text-ink">{c.title}</span>
                <span className="hidden truncate text-[13px] text-faint sm:inline">{c.sub}</span>
                <span className="ml-auto shrink-0 text-[12px] text-faint">{c.kind}</span>
              </button>
            ))}
          </div>
        ))}
        {!items.length && <div className="px-3 py-10 text-center text-[14px] text-muted">No results for “{q}”</div>}
      </div>
      <div className="flex h-11 items-center gap-3 border-t border-ink/[.07] bg-ink/[.02] px-3 text-[12px] text-muted">
        <Mark size={18} />
        <span className="ml-auto flex items-center gap-1.5 font-medium text-ink">{cur?.ext ? "Open link" : "Open"} <span className="kbd">↵</span></span>
        <span className="h-4 w-px bg-line-strong" />
        <span className="flex items-center gap-1.5">Navigate <span className="kbd">↑</span><span className="kbd">↓</span></span>
      </div>
    </div>
  );
}

const Ctx = createContext<{ open: () => void }>({ open: () => {} });
export const usePalette = () => useContext(Ctx);

/** Global ⌘K / Ctrl K palette. */
export function PaletteProvider({ children }: { children: ReactNode }) {
  const [on, setOn] = useState(false);
  const reduce = useReducedMotion();
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setOn((v) => !v); }
      else if (e.key === "Escape") setOn(false);
    };
    addEventListener("keydown", k); return () => removeEventListener("keydown", k);
  }, []);
  return (
    <Ctx.Provider value={{ open: () => setOn(true) }}>
      {children}
      {createPortal(
        <AnimatePresence>
          {on && (
            <motion.div className="fixed inset-0 z-[70] flex items-start justify-center bg-black/50 px-4 pt-[12vh] backdrop-blur-[2px]" onClick={() => setOn(false)}
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}>
              <motion.div className="w-full max-w-[680px]" onClick={(e) => e.stopPropagation()}
                initial={reduce ? false : { scale: 0.97, y: -6 }} animate={{ scale: 1, y: 0 }} exit={reduce ? undefined : { scale: 0.98, opacity: 0 }} transition={{ duration: 0.18, ease: [0.2, 0.8, 0.2, 1] }}>
                <Launcher onDone={() => setOn(false)} />
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>, document.body)}
    </Ctx.Provider>
  );
}
