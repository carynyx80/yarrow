import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { NavLink, Link, useLocation } from "react-router-dom";
import { motion, AnimatePresence, useReducedMotion } from "motion/react";
import { brand } from "@pkg/shared/src/brand";
import { copy } from "@pkg/shared/src/copy";
import { Mark } from "./Mark";
import { SocialLinks } from "./SocialLinks";
import { Icon } from "./icons";
import { Button, Drawer, Badge } from "./ui";
import { useWallet } from "../lib/wallet";
import { short } from "../lib/format";
import { play } from "../lib/audio";
import { getTheme, setTheme, type ThemePref } from "../lib/settings";
import * as local from "../lib/vault";
import { useApi } from "../lib/api";

const NAV = [
  { to: "/app", label: "Home", icon: Icon.home, end: true },
  { to: "/safe", label: "Safe", icon: Icon.safe },
  { to: "/cash", label: "Private Cash", icon: Icon.cash, end: true },
  { to: "/cash/receive", label: "Receive", icon: Icon.receive },
  { to: "/market", label: "Agents", icon: Icon.agents },
  { to: "/simulator", label: "Simulator", icon: Icon.sim },
  { to: "/proof", label: "Proof", icon: Icon.proof },
  { to: "/docs", label: "Docs", icon: Icon.docs },
  { to: "/settings", label: "Settings", icon: Icon.settings },
];
const TITLES: [RegExp, string][] = [[/^\/pay\//, "Pay"], [/^\/safe\/new/, "New Safe"], [/^\/safe\/0x[^/]+\/emergency/, "Freeze & Sweep"], [/^\/safe\/0x[^/]+\/recovery/, "Recovery"], [/^\/safe\/0x/, "Safe"], [/^\/safe/, "Safe"],
  [/^\/cash\/deposit/, "Deposit"], [/^\/cash\/send/, "Private Send"], [/^\/cash\/receive/, "Receive"], [/^\/cash\/notes/, "Notes"], [/^\/cash/, "Private Cash"],
  [/^\/simulator/, "Simulator"], [/^\/proof/, "Proof"], [/^\/docs/, "Docs"], [/^\/settings/, "Settings"], [/^\/operator/, "Operator"], [/^\/offline-recovery/, "Offline recovery"], [/^\/app$/, "Home"]];

export function useNotesLock() {
  return useSyncExternalStore(local.subscribe, local.isUnlocked, local.isUnlocked);
}

function WalletPill() {
  const w = useWallet();
  const [pick, setPick] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  if (!w.address) {
    return (
      <>
        <Button size="sm" onClick={async () => { setErr(null); if (w.providers.length > 1) setPick(true); else { try { await w.connect(); } catch (e) { setErr((e as Error).message); setPick(true); } } }}>Connect</Button>
        <Drawer open={pick} onClose={() => setPick(false)} title="Connect a wallet">
          {err && <p className="mb-4 text-danger">{err}</p>}
          {w.providers.length ? (
            <div className="space-y-2">{w.providers.map((p) => (
              <button key={p.info.uuid} className="stone stone-lift flex w-full items-center gap-3 p-3 text-left" onClick={async () => { try { await w.connect(p); setPick(false); } catch (e) { setErr((e as Error).message); } }}>
                <img src={p.info.icon} alt="" className="h-8 w-8 rounded-md" /> <span className="font-semibold">{p.info.name}</span>
              </button>))}</div>
          ) : (
            <p className="text-muted">No browser wallet detected. Install a wallet extension, or open this page in your mobile wallet's built-in browser. You can still use the Simulator, Proof and Docs without one.</p>
          )}
        </Drawer>
      </>
    );
  }
  return (
    <button onClick={() => w.disconnect()} title="Disconnect" className={`flex h-9 items-center gap-2 rounded-full border px-3 ${w.wrongChain ? "border-warn text-warn" : "border-line hover:border-line-strong"}`}>
      <span className={`h-2 w-2 rounded-full ${w.wrongChain ? "bg-warn" : "bg-safe"}`} />
      <span className="mono">{short(w.address)}</span>
    </button>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  const loc = useLocation();
  const w = useWallet();
  const unlocked = useNotesLock();
  const reduce = useReducedMotion();
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem("brand.sidebar") === "1");
  const [theme, setT] = useState<ThemePref>(getTheme());
  const [more, setMore] = useState(false);
  const health = useApi<{ ok: boolean }>("/healthz", 60_000);
  const [notice, setNotice] = useState(() => localStorage.getItem("brand.modeNotice") !== "hidden");
  const title = TITLES.find(([r]) => r.test(loc.pathname))?.[1] ?? brand.name;

  useEffect(() => { document.title = `${title} | ${brand.name}`; }, [title]);
  useEffect(() => { localStorage.setItem("brand.sidebar", collapsed ? "1" : "0"); }, [collapsed]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "[" && !(e.target as HTMLElement).closest("input,textarea")) setCollapsed((c) => !c); };
    window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k);
  }, []);
  useEffect(() => { setMore(false); window.scrollTo(0, 0); }, [loc.pathname]);
  useEffect(() => { const t = () => local.touch(); window.addEventListener("pointerdown", t); return () => window.removeEventListener("pointerdown", t); }, []);

  const cycleTheme = () => { const n: ThemePref = theme === "dark" ? "light" : theme === "light" ? "system" : "dark"; setTheme(n); setT(n); };
  const navItem = (n: (typeof NAV)[number], rail: boolean) => (
    <NavLink key={n.to} to={n.to} end={n.end} title={rail ? n.label : undefined}
      className={({ isActive }) => `flex h-10 items-center gap-3 rounded-[10px] px-3 text-[14px] font-medium transition ${isActive ? "bg-raised text-ink shadow-[var(--shadow-1)]" : "text-muted hover:text-ink"} ${rail ? "justify-center px-0" : ""}`}>
      {n.icon("h-5 w-5 shrink-0")}{!rail && <span>{n.label}</span>}
    </NavLink>
  );

  return (
    <div className="min-h-dvh bg-bg text-ink">
      {/* sidebar: tablet rail, desktop collapsible */}
      <aside className={`fixed inset-y-0 left-0 z-30 hidden flex-col border-r border-line bg-surface md:flex ${collapsed ? "w-[76px]" : "w-[76px] lg:w-64"}`}>
        <Link to="/" className={`flex h-16 items-center gap-3 px-5 ${collapsed ? "justify-center px-0" : "max-lg:justify-center max-lg:px-0"}`}>
          <Mark size={30} />{!collapsed && <span className="display-m hidden !text-[26px] lg:inline">{brand.name}</span>}
        </Link>
        <nav className="flex-1 space-y-1 px-3 py-2" aria-label="Main">
          {NAV.map((n) => <div key={n.to} className="contents">{collapsed ? navItem(n, true) : <><div className="hidden lg:block">{navItem(n, false)}</div><div className="lg:hidden">{navItem(n, true)}</div></>}</div>)}
        </nav>
        <div className={`space-y-2 border-t border-line p-3 ${collapsed ? "items-center" : ""}`}>
          {!collapsed && <div className="hidden flex-wrap gap-1.5 px-1 lg:flex"><Badge tone="info">Chain 4663</Badge><Badge>Custodial</Badge><Badge tone="warn">{brand.audit.reportUrl ? "Audited" : "Unaudited"}</Badge></div>}
          <button onClick={() => setCollapsed(!collapsed)} className="hidden h-9 w-full items-center justify-center gap-2 rounded-[10px] text-muted hover:text-ink lg:flex" title="Toggle sidebar ( [ )">
            {Icon.rail("h-5 w-5")}{!collapsed && <span className="text-[13px]">Collapse</span>}
          </button>
        </div>
      </aside>

      <div className={`${collapsed ? "md:pl-[76px]" : "md:pl-[76px] lg:pl-64"}`}>
        <header className="sticky top-0 z-20 flex h-16 items-center gap-2 border-b border-line bg-bg/80 px-4 backdrop-blur-[16px] sm:px-6">
          <Link to="/" className="md:hidden"><Mark size={26} /></Link>
          <div className="min-w-0 flex-1 truncate text-[18px] font-semibold leading-[26px]">{title}</div>
          <SocialLinks className="hidden lg:flex" />
          <button className="flex h-11 w-11 items-center justify-center rounded-[10px] text-muted hover:text-ink" onClick={cycleTheme} aria-label={`Theme: ${theme}`} title={`Theme: ${theme}`}>{theme === "light" ? Icon.sun() : theme === "dark" ? Icon.moon() : <span className="mono-s">AUTO</span>}</button>
          <button className="hidden h-11 w-11 items-center justify-center rounded-[10px] text-muted hover:text-ink sm:flex" onClick={() => { if (unlocked) { local.lock(); play("lock"); } }} aria-label={unlocked ? "Lock notes now" : "Notes locked"} title={unlocked ? "Lock notes now" : "Notes locked"}>{unlocked ? Icon.unlock() : Icon.lock()}</button>
          <WalletPill />
        </header>

        {w.wrongChain && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-warn/40 bg-warn/10 px-4 py-3 sm:px-6" role="alert">
            <span className="text-warn">Your wallet is on another network.</span>
            <Button size="sm" variant="outline" onClick={() => w.switchChain()}>Switch to Robinhood Chain</Button>
          </div>
        )}
        {health.error?.code === "OFFLINE" && <div className="border-b border-warn/40 bg-warn/10 px-4 py-2 text-[13px] text-warn sm:px-6" role="status">Live updates paused. The server is not responding; on-chain reads still work.</div>}
        {notice && (
          <div className="flex items-center gap-3 border-b border-line px-4 py-2 text-[13px] leading-5 text-muted sm:px-6">
            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />
            <span className="min-w-0 flex-1 truncate" title={copy.modeBanner}><span className="sm:hidden">Custodial mode.</span><span className="hidden sm:inline">Custodial mode: deposits are held in the company wallet and tracked by {brand.name}'s ledger.</span></span>
            <Link to="/docs/trust" className="shrink-0 text-accent hover:underline">How custody works</Link>
            <button onClick={() => { localStorage.setItem("brand.modeNotice", "hidden"); setNotice(false); }} className="shrink-0 rounded-md px-1 text-faint hover:text-ink" aria-label="Dismiss notice">✕</button>
          </div>
        )}

        <AnimatePresence mode="wait">
          <motion.main key={loc.pathname} initial={reduce ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={reduce ? undefined : { opacity: 0 }}
            transition={{ duration: 0.4, ease: [0.2, 0.8, 0.2, 1] }} className="mx-auto w-full max-w-[1280px] px-4 pb-32 pt-8 sm:px-6 md:pb-16 lg:px-10">
            {children}
          </motion.main>
        </AnimatePresence>
        <footer className="mx-auto hidden max-w-[1280px] px-10 pb-10 text-[13px] text-faint md:block">
          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-line pt-6">
            <span>{brand.legal.notAffiliated}</span>
            <nav className="flex flex-wrap gap-5" aria-label="Footer">
              <Link to="/how-it-works" className="hover:text-ink">How it works</Link><Link to="/docs/risk" className="hover:text-ink">Risks</Link><Link to="/docs/terms" className="hover:text-ink">Terms</Link>
              <a href={brand.socials.x} target="_blank" rel="noopener noreferrer" className="hover:text-ink">X</a><a href={brand.socials.github} target="_blank" rel="noopener noreferrer" className="hover:text-ink">GitHub</a>
            </nav>
          </div>
        </footer>
      </div>

      {/* mobile bottom nav */}
      <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/90 backdrop-blur-[16px] safe-bottom md:hidden" aria-label="Main">
        <div className="mx-auto grid h-16 max-w-md grid-cols-5 items-center">
          {[NAV[0], NAV[1]].map((n) => (
            <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => `flex h-full flex-col items-center justify-center gap-0.5 text-[11px] font-semibold ${isActive ? "text-ink" : "text-faint"}`}>{n.icon()}{n.label}</NavLink>
          ))}
          <Link to="/cash/send" aria-label="Private Send" className="-mt-6 mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-accent text-accent-ink shadow-[var(--shadow-2)]">{Icon.send("h-6 w-6")}</Link>
          <NavLink to="/cash" end className={({ isActive }) => `flex h-full flex-col items-center justify-center gap-0.5 text-[11px] font-semibold ${isActive ? "text-ink" : "text-faint"}`}>{Icon.cash()}Cash</NavLink>
          <button onClick={() => setMore(true)} className="flex h-full flex-col items-center justify-center gap-0.5 text-[11px] font-semibold text-faint">{Icon.more()}More</button>
        </div>
      </nav>
      <Drawer open={more} onClose={() => setMore(false)} title="More">
        <div className="grid grid-cols-2 gap-2">
          {[NAV[3], NAV[4], NAV[5], NAV[6], NAV[7]].map((n) => (
            <Link key={n.to} to={n.to} className="stone flex h-16 items-center gap-3 px-4 font-semibold">{n.icon()}{n.label}</Link>
          ))}
          <button className="stone flex h-16 items-center gap-3 px-4 font-semibold" onClick={() => { local.lock(); setMore(false); }}>{Icon.lock()}Lock notes</button>
        </div>
        <p className="mt-6 text-[13px] text-faint">{brand.legal.notAffiliated}</p>
      </Drawer>
    </div>
  );
}
