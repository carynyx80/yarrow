import { createContext, useCallback, useContext, useEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { play, haptic } from "../lib/audio";
import { group4, short } from "../lib/format";
import type { ApiErr } from "../lib/api";
import { CHAIN } from "../lib/wallet";

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "ghost" | "danger" | "outline"; size?: "md" | "lg" | "sm"; busy?: boolean };
export function Button({ variant = "primary", size = "md", busy, className = "", children, onClick, disabled, ...p }: BtnProps) {
  const v = {
    primary: "bg-ink text-bg shadow-[0_1px_0_rgba(255,255,255,.4)_inset,0_6px_20px_rgba(0,0,0,.35)] hover:bg-ink/90",
    outline: "border border-accent text-accent hover:bg-accent/10",
    ghost: "border border-ink/10 bg-ink/[.04] text-ink hover:border-ink/20 hover:bg-ink/[.08]",
    danger: "bg-danger text-white hover:brightness-110",
  }[variant];
  const s = { sm: "h-9 px-3 text-[13px]", md: "h-11 px-4 text-[14px]", lg: "h-13 px-6 text-[15px]" }[size];
  return (
    <button {...p} disabled={disabled || busy}
      onClick={(e) => { play("click"); haptic(6); onClick?.(e); }}
      className={`inline-flex min-w-11 items-center justify-center gap-2 rounded-[10px] font-semibold leading-5 transition duration-150 ease-[var(--ease-stone)] disabled:cursor-not-allowed disabled:opacity-45 ${v} ${s} ${className}`}>
      {busy && <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden />}
      {children}
    </button>
  );
}

export const Card = ({ children, className = "", lift }: { children: ReactNode; className?: string; lift?: boolean }) =>
  <div className={`stone p-5 sm:p-6 ${lift ? "stone-lift" : ""} ${className}`}>{children}</div>;
export const Eyebrow = ({ children }: { children: ReactNode }) => <div className="eyebrow">{children}</div>;

export function PageHeader({ eyebrow, title, children, actions }: { eyebrow?: string; title: ReactNode; children?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {eyebrow && <Eyebrow>{eyebrow}</Eyebrow>}
        <h1 className="display-l mt-2">{title}</h1>
        {children && <p className="body-l measure mt-3 text-muted">{children}</p>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap gap-2">{actions}</div>}
    </header>
  );
}

export function Copy({ text, label = "Copy" }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button type="button" aria-label={label} title={label}
      onClick={() => { navigator.clipboard?.writeText(text); setDone(true); haptic(); setTimeout(() => setDone(false), 1400); }}
      className="inline-flex h-7 min-w-7 items-center justify-center rounded-md border border-line px-1.5 text-faint hover:text-ink">
      <span className="mono-s">{done ? "Copied" : "Copy"}</span>
    </button>
  );
}
export function Addr({ a, link = true }: { a?: string | null; link?: boolean }) {
  if (!a) return <span className="text-faint">Not set</span>;
  return (
    <span className="inline-flex items-center gap-1.5 align-middle">
      {link ? <a href={`${CHAIN.explorer}/address/${a}`} target="_blank" rel="noreferrer" title={a} className="mono underline decoration-line underline-offset-4 hover:decoration-accent">{short(a)}</a>
        : <span className="mono" title={a}>{short(a)}</span>}
      <Copy text={a} label="Copy address" />
    </span>
  );
}
export const TxLink = ({ h }: { h?: string | null }) => h ? <a className="mono underline decoration-line underline-offset-4 hover:decoration-accent" href={`${CHAIN.explorer}/tx/${h}`} target="_blank" rel="noreferrer" title={h}>{short(h)}</a> : <span className="text-faint">Pending</span>;
export const HashBlock = ({ h }: { h: string }) => <span className="mono-s break-all text-muted" title={h}>{group4(h)}</span>;

export const Skeleton = ({ className = "h-5 w-full" }: { className?: string }) => <div className={`shimmer ${className}`} aria-hidden />;
export function LoadingRows({ n = 3 }: { n?: number }) {
  return <div className="space-y-3" role="status" aria-label="Loading">{Array.from({ length: n }, (_, i) => <Skeleton key={i} className="h-12 w-full" />)}</div>;
}
export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-3 rounded-[14px] border border-dashed border-line-strong p-6">
      <div className="text-[18px] font-semibold leading-[26px]">{title}</div>
      {children && <p className="measure text-muted">{children}</p>}
      {action}
    </div>
  );
}
export function ErrorState({ error, retry }: { error: ApiErr | Error | null; retry?: () => void }) {
  const [open, setOpen] = useState(false);
  if (!error) return null;
  return (
    <div role="alert" className="rounded-[14px] border border-danger/40 bg-danger/5 p-4">
      <div className="font-semibold text-danger">{error.message}</div>
      <div className="mt-2 flex items-center gap-3">
        {retry && <Button size="sm" variant="ghost" onClick={retry}>Retry</Button>}
        {"code" in error && <button className="label text-faint underline" onClick={() => setOpen(!open)}>{open ? "Hide details" : "Details"}</button>}
      </div>
      {open && "code" in error && <div className="mono-s mt-2 text-faint">code: {(error as ApiErr).code}</div>}
    </div>
  );
}
export function Badge({ tone = "neutral", children }: { tone?: "neutral" | "safe" | "warn" | "danger" | "info" | "accent"; children: ReactNode }) {
  const t = { neutral: "border-line-strong text-muted", safe: "border-safe/50 text-safe", warn: "border-warn/50 text-warn", danger: "border-danger/50 text-danger", info: "border-info/50 text-info", accent: "border-accent/50 text-accent" }[tone];
  return <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold uppercase leading-4 tracking-[.1em] ${t}`}>{children}</span>;
}

export function Field({ label, hint, error, children }: { label: string; hint?: ReactNode; error?: string | null; children: ReactNode }) {
  return (
    <label className="block">
      <span className="label text-muted">{label}</span>
      <div className="mt-1.5">{children}</div>
      {hint && !error && <span className="mt-1.5 block text-[13px] text-faint">{hint}</span>}
      {error && <span className="mt-1.5 block text-[13px] text-danger" role="alert">{error}</span>}
    </label>
  );
}
export const inputCls = "h-11 w-full rounded-[10px] border border-line bg-raised px-3 outline-none transition focus:border-accent";
export const Input = (p: React.InputHTMLAttributes<HTMLInputElement>) => <input {...p} className={`${inputCls} ${p.className ?? ""}`} />;
export const Textarea = (p: React.TextareaHTMLAttributes<HTMLTextAreaElement>) => <textarea {...p} className={`w-full rounded-[10px] border border-line bg-raised p-3 outline-none transition focus:border-accent ${p.className ?? ""}`} />;

export function Drawer({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "Tab" && ref.current) {
        const f = ref.current.querySelectorAll<HTMLElement>("button, a, input, textarea, select, [tabindex]:not([tabindex='-1'])");
        if (!f.length) return;
        const first = f[0], last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) { last.focus(); e.preventDefault(); }
        else if (!e.shiftKey && document.activeElement === last) { first.focus(); e.preventDefault(); }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => { window.removeEventListener("keydown", onKey); prev?.focus(); };
  }, [open, onClose]);
  const mobile = typeof window !== "undefined" && window.innerWidth < 768;
  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50">
          <motion.div className="absolute inset-0 bg-black/55" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
          <motion.div ref={ref} tabIndex={-1} role="dialog" aria-modal aria-label={title}
            drag={mobile && !reduce ? "y" : false} dragConstraints={{ top: 0, bottom: 0 }} dragElastic={{ top: 0, bottom: 0.6 }}
            onDragEnd={(_, i) => { if (i.offset.y > 120) onClose(); }}
            initial={reduce ? { opacity: 0 } : mobile ? { y: "100%" } : { x: "100%" }} animate={reduce ? { opacity: 1 } : mobile ? { y: 0 } : { x: 0 }} exit={reduce ? { opacity: 0 } : mobile ? { y: "100%" } : { x: "100%" }}
            transition={{ duration: 0.32, ease: [0.2, 0.8, 0.2, 1] }}
            className="absolute bottom-0 right-0 max-h-[92vh] w-full overflow-y-auto rounded-t-[20px] border border-line bg-surface/95 p-6 shadow-[var(--shadow-2)] outline-none backdrop-blur-[16px] safe-bottom md:top-0 md:max-h-none md:w-[480px] md:rounded-none md:rounded-l-[20px]">
            <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-line-strong md:hidden" />
            <div className="mb-5 flex items-center justify-between">
              <h2 className="display-m">{title}</h2>
              <Button variant="ghost" size="sm" onClick={onClose} aria-label="Close">Close</Button>
            </div>
            {children}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

// ---- toasts ----
type Toast = { id: number; text: string; tone: "info" | "safe" | "danger"; tx?: string };
const ToastCtx = createContext<(t: Omit<Toast, "id">) => void>(() => {});
export const useToast = () => useContext(ToastCtx);
export function ToastProvider({ children }: { children: ReactNode }) {
  const [list, setList] = useState<Toast[]>([]);
  const push = useCallback((t: Omit<Toast, "id">) => {
    const id = Date.now() + Math.random();
    setList((l) => [...l, { ...t, id }]);
    setTimeout(() => setList((l) => l.filter((x) => x.id !== id)), 6000);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="pointer-events-none fixed bottom-24 right-4 z-[60] flex w-[min(380px,calc(100vw-2rem))] flex-col gap-2 md:bottom-6" aria-live="polite">
        <AnimatePresence>
          {list.map((t) => (
            <motion.div key={t.id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 8 }}
              className={`pointer-events-auto stone p-4 ${t.tone === "danger" ? "border-danger/50" : t.tone === "safe" ? "border-safe/50" : ""}`}>
              <div className="text-[14px]">{t.text}</div>
              {t.tx && <div className="mt-1"><TxLink h={t.tx} /></div>}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </ToastCtx.Provider>
  );
}

export function Step({ state, title, children }: { state: "todo" | "active" | "done" | "error"; title: string; children?: ReactNode }) {
  const dot = { todo: "border-line-strong", active: "border-accent", done: "border-safe bg-safe", error: "border-danger bg-danger" }[state];
  return (
    <li className="relative flex gap-4 pb-6 last:pb-0">
      <span className={`mt-1 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 ${dot}`}>
        {state === "active" && <span className="h-2 w-2 animate-pulse rounded-full bg-accent" />}
        {state === "done" && <svg viewBox="0 0 12 12" className="h-3 w-3 text-bg" aria-hidden><path d="M2.5 6.2l2.2 2.2 4.8-4.9" stroke="currentColor" strokeWidth="1.8" fill="none" /></svg>}
      </span>
      <div className="min-w-0 flex-1">
        <div className={`font-semibold ${state === "todo" ? "text-faint" : ""}`}>{title}<span className="sr-only"> — {state}</span></div>
        {children && <div className="mt-1 text-[14px] text-muted">{children}</div>}
      </div>
    </li>
  );
}

export function Meter({ value, max, tone = "accent" }: { value: number; max: number; tone?: "accent" | "warn" | "danger" | "safe" }) {
  const c = { accent: "bg-accent", warn: "bg-warn", danger: "bg-danger", safe: "bg-safe" }[tone];
  return <div className="h-1.5 w-full overflow-hidden rounded-full bg-raised" role="meter" aria-valuenow={value} aria-valuemin={0} aria-valuemax={max}><div className={`h-full ${c}`} style={{ width: `${Math.min(100, (value / Math.max(max, 1)) * 100)}%` }} /></div>;
}
