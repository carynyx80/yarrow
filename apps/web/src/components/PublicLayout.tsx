import { useEffect, useState, type ReactNode } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { brand } from "@pkg/shared/src/brand";
import { Mark } from "./Mark";
import { SocialLinks } from "./SocialLinks";
import { usePalette } from "./CommandPalette";

const LINKS = [
  { to: "/how-it-works", label: "How it works" },
  { to: "/simulator", label: "Simulator" },
  { to: "/proof", label: "Proof" },
  { to: "/docs", label: "Docs" },
];

export function PublicLayout({ title, children }: { title?: string; children: ReactNode }) {
  const loc = useLocation();
  const pal = usePalette();
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => { document.title = title ? `${title} | ${brand.name}` : `${brand.name} | ${brand.tagline}`; }, [title]);
  useEffect(() => { setOpen(false); if (!loc.hash) window.scrollTo(0, 0); }, [loc.pathname, loc.hash]);
  useEffect(() => { const f = () => setScrolled(scrollY > 8); f(); addEventListener("scroll", f, { passive: true }); return () => removeEventListener("scroll", f); }, []);
  const mac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);
  return (
    <div className="min-h-dvh bg-bg text-ink">
      <header className={`sticky top-0 z-30 transition-[background,border-color] duration-200 ${scrolled || open ? "border-b border-ink/[.06] bg-bg/70 backdrop-blur-[20px]" : "border-b border-transparent"}`}>
        <div className="mx-auto flex h-16 max-w-[1204px] items-center gap-6 px-5 sm:px-6">
          <Link to="/" className="flex items-center gap-2"><Mark size={26} /><span className="text-[17px] font-semibold tracking-[-0.02em]">{brand.name}</span></Link>
          <nav className="mx-auto hidden items-center gap-1 md:flex" aria-label="Site">
            {LINKS.map((l) => <NavLink key={l.to} to={l.to} className={({ isActive }) => `rounded-[8px] px-3 py-1.5 text-[14px] font-medium transition-colors ${isActive ? "text-ink" : "text-muted hover:text-ink"}`}>{l.label}</NavLink>)}
          </nav>
          <div className="ml-auto flex items-center gap-1.5 md:ml-0">
            <button onClick={pal.open} className="hidden h-9 items-center gap-2 rounded-[8px] px-2.5 text-[13px] text-muted transition-colors hover:bg-ink/[.06] hover:text-ink lg:flex" aria-label="Open command palette">
              Search <span className="kbd">{mac ? "⌘" : "Ctrl"}</span><span className="kbd">K</span>
            </button>
            <SocialLinks className="hidden sm:flex" size={16} />
            <Link to="/app" className="ml-1 hidden h-9 items-center rounded-[8px] bg-ink px-3.5 text-[14px] font-semibold text-bg shadow-[0_1px_0_rgba(255,255,255,.4)_inset] transition hover:bg-ink/90 sm:inline-flex">Open app</Link>
            <button className="flex h-10 w-10 items-center justify-center rounded-[8px] text-muted hover:text-ink md:hidden" aria-label="Menu" aria-expanded={open} onClick={() => setOpen(!open)}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">{open ? <path d="M6 6l12 12M18 6L6 18" /> : <path d="M4 8h16M4 16h16" />}</svg>
            </button>
          </div>
        </div>
        {open && (
          <nav className="border-t border-ink/[.06] px-5 py-3 md:hidden" aria-label="Site">
            {LINKS.map((l) => <Link key={l.to} to={l.to} className="block rounded-[8px] px-3 py-3 text-[15px] font-medium text-muted hover:text-ink">{l.label}</Link>)}
            <SocialLinks className="mt-1 px-1" />
            <Link to="/app" className="mt-3 flex h-11 items-center justify-center rounded-[10px] bg-ink font-semibold text-bg">Open app</Link>
          </nav>
        )}
      </header>
      <main>{children}</main>
      <footer className="border-t border-ink/[.06]">
        <div className="mx-auto grid max-w-[1204px] gap-10 px-5 py-14 sm:px-6 md:grid-cols-[1.6fr_1fr_1fr_1fr]">
          <div>
            <Link to="/" className="flex items-center gap-2"><Mark size={24} /><span className="text-[16px] font-semibold tracking-[-0.02em]">{brand.name}</span></Link>
            <p className="mt-3 max-w-xs text-[14px] leading-6 text-muted">{brand.description}</p>
            <SocialLinks className="mt-4 -ml-2.5" size={16} />
          </div>
          <FooterCol title="Product" links={[["/app", "App"], ["/cash", "Private Cash"], ["/safe", "Safe"], ["/simulator", "Simulator"]]} />
          <FooterCol title="Learn" links={[["/how-it-works", "How it works"], ["/docs/trust", "Trust model"], ["/docs/security", "Security"], ["/docs/privacy", "Privacy"]]} />
          <FooterCol title="Verify" links={[["/proof", "Proof of reserves"], ["/docs/risk", "Risks"], ["/docs/terms", "Terms"], ["/docs/safe", "The Safe"]]} />
        </div>
        <div className="mx-auto flex max-w-[1204px] flex-wrap items-center justify-between gap-3 border-t border-ink/[.06] px-5 py-6 text-[13px] text-faint sm:px-6">
          <span>{brand.legal.notAffiliated}</span>
          <span>© {new Date().getFullYear()} {brand.name}</span>
        </div>
      </footer>
    </div>
  );
}
function FooterCol({ title, links }: { title: string; links: [string, string][] }) {
  return (
    <div>
      <div className="text-[13px] font-semibold text-ink">{title}</div>
      <ul className="mt-4 space-y-2.5">{links.map(([to, l]) => <li key={to}><Link to={to} className="text-[14px] text-muted transition-colors hover:text-ink">{l}</Link></li>)}</ul>
    </div>
  );
}
