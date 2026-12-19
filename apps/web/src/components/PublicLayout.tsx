import { useEffect, useState, type ReactNode } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { brand } from "@pkg/shared/src/brand";
import { Mark } from "./Mark";
import { Button } from "./ui";
import { SocialLinks } from "./SocialLinks";

const LINKS = [
  { to: "/how-it-works", label: "How it works" },
  { to: "/proof", label: "Proof" },
  { to: "/docs", label: "Docs" },
  { to: "/simulator", label: "Simulator" },
];

export function PublicLayout({ title, children }: { title?: string; children: ReactNode }) {
  const loc = useLocation();
  const [open, setOpen] = useState(false);
  useEffect(() => { document.title = title ? `${title} | ${brand.name}` : `${brand.name} | ${brand.tagline}`; }, [title]);
  useEffect(() => { setOpen(false); if (!loc.hash) window.scrollTo(0, 0); }, [loc.pathname, loc.hash]);
  return (
    <div className="min-h-dvh bg-bg text-ink">
      <header className="sticky top-0 z-30 border-b border-line bg-bg/80 backdrop-blur-[16px]">
        <div className="mx-auto flex h-16 max-w-[1200px] items-center gap-6 px-4 sm:px-6 lg:px-10">
          <Link to="/" className="flex items-center gap-2.5"><Mark size={28} /><span className="display-m !text-[26px]">{brand.name}</span></Link>
          <nav className="ml-4 hidden flex-1 items-center gap-1 md:flex" aria-label="Site">
            {LINKS.map((l) => <NavLink key={l.to} to={l.to} className={({ isActive }) => `rounded-[10px] px-3 py-2 text-[14px] font-medium transition ${isActive ? "text-ink" : "text-muted hover:text-ink"}`}>{l.label}</NavLink>)}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <SocialLinks className="hidden sm:flex" />
            <Link to="/app" className="hidden sm:block"><Button size="sm">Open app</Button></Link>
            <button className="flex h-11 w-11 items-center justify-center rounded-[10px] text-muted hover:text-ink md:hidden" aria-label="Menu" aria-expanded={open} onClick={() => setOpen(!open)}>
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">{open ? <path d="M6 6l12 12M18 6L6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}</svg>
            </button>
          </div>
        </div>
        {open && (
          <nav className="border-t border-line px-4 py-3 md:hidden" aria-label="Site">
            {LINKS.map((l) => <Link key={l.to} to={l.to} className="block rounded-[10px] px-3 py-3 font-medium text-muted hover:text-ink">{l.label}</Link>)}
            <SocialLinks className="mt-2 px-1" />
            <Link to="/app" className="mt-2 block"><Button className="w-full">Open app</Button></Link>
          </nav>
        )}
      </header>
      <main>{children}</main>
      <footer className="border-t border-line">
        <div className="mx-auto grid max-w-[1200px] gap-8 px-4 py-12 sm:px-6 md:grid-cols-[1.4fr_1fr_1fr_1fr] lg:px-10">
          <div>
            <div className="flex items-center gap-2.5"><Mark size={24} /><span className="display-m !text-[22px]">{brand.name}</span></div>
            <p className="mt-3 max-w-xs text-[14px] text-muted">{brand.description}</p>
            <SocialLinks className="mt-4 -ml-2.5" />
          </div>
          <FooterCol title="Product" links={[["/app", "App"], ["/safe", "Safe"], ["/cash", "Private Cash"], ["/simulator", "Simulator"]]} />
          <FooterCol title="Learn" links={[["/how-it-works", "How it works"], ["/docs/trust", "Trust model"], ["/docs/security", "Security"], ["/docs/privacy", "Privacy"]]} />
          <FooterCol title="Verify" links={[["/proof", "Proof of reserves"], ["/docs/risk", "Risks"], ["/docs/terms", "Terms"], ["/docs/safe", "The Safe"]]} />
        </div>
        <div className="mx-auto max-w-[1200px] px-4 pb-10 text-[13px] text-faint sm:px-6 lg:px-10">{brand.legal.notAffiliated}</div>
      </footer>
    </div>
  );
}
function FooterCol({ title, links }: { title: string; links: [string, string][] }) {
  return (
    <div>
      <div className="eyebrow">{title}</div>
      <ul className="mt-3 space-y-2">{links.map(([to, l]) => <li key={to}><Link to={to} className="text-[14px] text-muted hover:text-ink">{l}</Link></li>)}</ul>
    </div>
  );
}
