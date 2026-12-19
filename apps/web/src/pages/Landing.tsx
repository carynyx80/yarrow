import { Link } from "react-router-dom";
import { motion, useReducedMotion } from "motion/react";
import { brand } from "@pkg/shared/src/brand";
import { copy } from "@pkg/shared/src/copy";
import { COMPANY_WALLET } from "@pkg/shared/src/params";
import { denominations } from "@pkg/shared/src/tokens";
import { PublicLayout } from "../components/PublicLayout";
import { Copy } from "../components/ui";
import { AppIcon } from "../components/Mark";
import { Launcher, CmdIcon } from "../components/CommandPalette";
import { ScrollStory } from "../components/ScrollStory";
import { PrivacyArchitecture } from "../components/PrivacyArchitecture";
import { useApi } from "../lib/api";

type Stats = { shieldedDeposits: number; shieldedWithdrawals: number; safes: number; emergencySweeps: number };

function Reveal({ children, delay = 0, className = "" }: { children: React.ReactNode; delay?: number; className?: string }) {
  const reduce = useReducedMotion();
  return (
    <motion.div className={className} initial={reduce ? false : { opacity: 0, y: 20 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: "-80px" }}
      transition={{ duration: 0.7, delay, ease: [0.2, 0.8, 0.2, 1] }}>{children}</motion.div>
  );
}

const Wrap = ({ children, className = "" }: { children: React.ReactNode; className?: string }) => <div className={`mx-auto max-w-[1204px] px-5 sm:px-6 ${className}`}>{children}</div>;

function SectionHead({ eyebrow, title, children, center }: { eyebrow?: string; title: React.ReactNode; children?: React.ReactNode; center?: boolean }) {
  return (
    <Reveal className={center ? "mx-auto max-w-3xl text-center" : "max-w-3xl"}>
      {eyebrow && <div className="eyebrow">{eyebrow}</div>}
      <h2 className="display-l text-grad mt-3">{title}</h2>
      {children && <p className={`body-l mt-4 text-muted ${center ? "mx-auto max-w-2xl" : "max-w-2xl"}`}>{children}</p>}
    </Reveal>
  );
}

/** Angled glass slats lit from behind, the hero backdrop. */
function Beams() {
  const reduce = useReducedMotion();
  return (
    <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-[760px] overflow-hidden [mask-image:linear-gradient(to_bottom,black_45%,transparent)]">
      <div className="absolute left-1/2 top-[-120px] h-[620px] w-[1400px] -translate-x-1/2 rounded-full bg-[radial-gradient(closest-side,rgba(255,80,80,.38),rgba(255,80,80,0))] blur-2xl" />
      <div className="absolute left-[56%] top-[-300px] flex h-[1000px] gap-[14px] [transform:translateX(-50%)_rotate(-24deg)_skewX(-8deg)]">
        {Array.from({ length: 13 }, (_, i) => {
          const d = Math.abs(i - 6);
          return (
            <span key={i} className={`block h-full w-[46px] rounded-[3px] ${reduce ? "" : "beam"}`} style={{
              animationDelay: `${(i % 5) * 0.7}s`, opacity: 1 - d * 0.12,
              background: `linear-gradient(180deg, rgba(255,99,99,0) 0%, rgba(255,110,110,${0.75 - d * 0.06}) 38%, rgba(255,190,190,${0.95 - d * 0.08}) 50%, rgba(255,70,70,${0.6 - d * 0.05}) 62%, rgba(255,99,99,0) 100%)`,
              boxShadow: "inset 1px 0 0 rgba(255,255,255,.35), inset -6px 0 12px rgba(120,0,0,.35)",
            }} />
          );
        })}
      </div>
      <div className="absolute inset-x-0 bottom-0 h-64 bg-gradient-to-b from-transparent to-bg" />
    </div>
  );
}

export default function Landing() {
  const stats = useApi<Stats>("/v1/stats", 60_000);
  const usdg = denominations.filter((d) => d.symbol === "USDG").map((d) => d.label);
  const weth = denominations.filter((d) => d.symbol === "WETH").map((d) => d.label);
  const live = stats.data && Object.values(stats.data).some((v) => v > 0);
  return (
    <PublicLayout>
      {/* hero */}
      <section className="relative -mt-16 overflow-hidden pt-16">
        <Beams />
        <Wrap className="relative pb-10 pt-28 text-center sm:pt-36">
          <Reveal>
            <Link to="/simulator" className="glass mx-auto inline-flex items-center gap-2 rounded-full py-1 pl-1 pr-3 text-[13px] text-muted transition-colors hover:text-ink">
              <span className="rounded-full bg-accent/15 px-2 py-0.5 text-[12px] font-semibold text-accent">New</span> Try the attack simulator <span aria-hidden>→</span>
            </Link>
            <h1 className="display-xl text-grad mx-auto mt-7 max-w-4xl">Private money that fights back.</h1>
            <p className="body-l mx-auto mt-5 max-w-xl text-muted">{brand.description}</p>
            <div className="mt-9 flex flex-wrap justify-center gap-3">
              <Link to="/app" className="inline-flex h-12 items-center gap-2.5 rounded-[12px] bg-ink pl-2 pr-5 text-[15px] font-semibold text-bg shadow-[0_1px_0_rgba(255,255,255,.5)_inset,0_10px_30px_rgba(255,80,80,.25)] transition hover:bg-ink/90">
                <AppIcon size={30} /> Open {brand.name}
              </Link>
              <Link to="/how-it-works" className="glass inline-flex h-12 items-center rounded-[12px] px-5 text-[15px] font-semibold text-ink transition hover:bg-ink/[.08]">How it works</Link>
            </div>
            <p className="mt-5 text-[13px] text-faint">Custodial and unaudited. <Link to="/docs/trust" className="underline decoration-line-strong underline-offset-4 hover:text-ink">Read the trust model</Link>.</p>
          </Reveal>
          <Reveal delay={0.15} className="relative mx-auto mt-16 max-w-[760px]">
            <div aria-hidden className="absolute -inset-x-10 -top-10 bottom-0 rounded-[40px] bg-[radial-gradient(closest-side,rgba(255,99,99,.18),transparent)] blur-2xl" />
            <Launcher autoFocus={false} className="relative" />
            <p className="mt-4 text-[13px] text-faint">It works. Type to search, then press <span className="kbd">↵</span>. Press <span className="kbd">⌘</span> <span className="kbd">K</span> on any page.</p>
          </Reveal>
        </Wrap>
      </section>

      {live && stats.data && (
        <Wrap className="py-10">
          <div className="grid grid-cols-2 gap-px overflow-hidden rounded-[16px] border border-line bg-line md:grid-cols-4">
            {([["Safes created", stats.data.safes], ["Private deposits", stats.data.shieldedDeposits], ["Private withdrawals", stats.data.shieldedWithdrawals], ["Emergency sweeps", stats.data.emergencySweeps]] as const).map(([l, v]) => (
              <div key={l} className="bg-bg px-6 py-6"><div className="text-[32px] font-semibold tracking-[-0.03em]">{v}</div><div className="mt-1 text-[13px] text-muted">{l}</div></div>
            ))}
          </div>
        </Wrap>
      )}

      {/* statement */}
      <Wrap className="py-24 sm:py-32">
        <Reveal className="mx-auto max-w-4xl text-center">
          <p className="text-[28px] font-semibold leading-[1.25] tracking-[-0.03em] text-faint sm:text-[40px]">
            A stolen key usually means an empty wallet in one transaction. <span className="text-ink">With {brand.name}, it means an alert, a countdown, and a button that sends everything to safety.</span>
          </p>
        </Reveal>
      </Wrap>

      {/* bento */}
      <Wrap className="pb-28">
        <SectionHead eyebrow="Everything in one place" title="Built for the worst day, pleasant every other day.">
          Two tools that work together. Private Cash for paying without a trail, and the Safe for savings a thief cannot rush.
        </SectionHead>
        <div className="mt-14 grid gap-4 md:grid-cols-6">
          <Bento className="md:col-span-4" title="Private Cash" to="/cash" icon={<CmdIcon icon="send" tint="#56C2FF" size={28} />}
            text="Deposit a set amount, keep a private note in your browser, and withdraw anywhere. A proof shows you own a deposit without revealing which one.">
            <div className="flex flex-wrap gap-2">
              {usdg.map((v) => <Chip key={v}>{v} USDG</Chip>)}{weth.map((v) => <Chip key={v}>{v} WETH</Chip>)}
            </div>
          </Bento>
          <Bento className="md:col-span-2" title="A delay you choose" to="/safe/new" icon={<CmdIcon icon="safe" tint="#59D499" size={28} />} text="Every Safe withdrawal waits from 1 hour to 7 days before it pays.">
            <Ring />
          </Bento>
          <Bento className="md:col-span-2" title="Guardian alerts" to="/safe" icon={<CmdIcon icon="bolt" tint="#FFC531" size={28} />} text="Push, email or webhook the moment a withdrawal is requested.">
            <div className="glass rounded-[14px] p-3 text-left">
              <div className="flex items-center gap-2 text-[12px] text-faint"><AppIcon size={18} /> {brand.name} <span className="ml-auto">now</span></div>
              <div className="mt-1.5 text-[13px] font-semibold">Withdrawal requested from your Safe</div>
              <div className="mt-2 flex gap-2"><span className="rounded-[8px] bg-danger px-2.5 py-1 text-[12px] font-semibold text-white">Cancel it</span><span className="rounded-[8px] bg-ink/[.08] px-2.5 py-1 text-[12px] text-muted">Details</span></div>
            </div>
          </Bento>
          <Bento className="md:col-span-2" title="Freeze and sweep" to="/simulator" icon={<CmdIcon icon="snow" tint="#56C2FF" size={28} />} text="Your 24 recovery words freeze the Safe and move everything to your backup address.">
            <div className="flex items-center justify-center gap-3"><span className="keycap !h-12 !w-12 !text-[18px]">F</span><span className="text-[13px] text-muted">in the simulator</span></div>
          </Bento>
          <Bento className="md:col-span-2" title="Spending limits" to="/safe" icon={<CmdIcon icon="shield" tint="#B48CFF" size={28} />} text="Small everyday amounts move faster. Raising a limit takes the full wait.">
            <div><div className="flex justify-between text-[12px] text-faint"><span>Example daily limit</span><span>120 of 500 USDG</span></div><div className="mt-2 h-2 overflow-hidden rounded-full bg-ink/[.08]"><div className="h-full w-[24%] rounded-full bg-gradient-to-r from-[#B48CFF] to-[#7C5CFF]" /></div></div>
          </Bento>
          <Bento className="md:col-span-3" title="Payment links" to="/cash/receive" icon={<CmdIcon icon="link" tint="#B48CFF" size={28} />} text="Share one link. Every payment lands at a fresh private address only you can find.">
            <div className="glass flex items-center gap-3 rounded-[12px] px-3 py-2.5"><span className="mono truncate text-muted">{brand.domain}/pay/</span><span className="ml-auto rounded-[6px] bg-ink/[.08] px-2 py-0.5 text-[12px] text-muted">Copy</span></div>
          </Bento>
          <Bento className="md:col-span-3" title="Passkey unlock" to="/settings" icon={<CmdIcon icon="gear" tint="#8E8E93" size={28} />} text="Open your private notes with Face ID, Touch ID or a security key. Your passphrase still works.">
            <div className="flex gap-2"><Chip>Face ID</Chip><Chip>Touch ID</Chip><Chip>Security key</Chip></div>
          </Bento>
        </div>
      </Wrap>

      <PrivacyArchitecture />

      {/* keycaps */}
      <section className="relative overflow-hidden border-y border-line">
        <div aria-hidden className="grid-bg absolute inset-0 [mask-image:radial-gradient(ellipse_at_center,black,transparent_70%)]" />
        <Wrap className="relative grid items-center gap-14 py-24 lg:grid-cols-2">
          <SectionHead eyebrow="Attack simulator" title="Three keys between a thief and your savings.">
            Play through a real attack on a Safe with example numbers. Cancel, freeze, or do nothing, and see what happens. Nothing touches real funds.
          </SectionHead>
          <Reveal delay={0.1} className="flex flex-col items-center gap-8">
            <div className="flex gap-5">
              {[["C", "Cancel"], ["F", "Freeze"], ["N", "Nothing"]].map(([k, l]) => (
                <div key={k} className="flex flex-col items-center gap-4"><span className="keycap !h-20 !w-20 !text-[30px]">{k}</span><span className="text-[13px] text-muted">{l}</span></div>
              ))}
            </div>
            <Link to="/simulator" className="inline-flex h-11 items-center rounded-[10px] bg-ink px-5 text-[14px] font-semibold text-bg transition hover:bg-ink/90">Start the simulator</Link>
          </Reveal>
        </Wrap>
      </section>

      {/* film */}
      <ScrollStory />

      {/* fees */}
      <Wrap className="py-28">
        <SectionHead center eyebrow="Fees" title="Simple, and shown before you sign.">No subscriptions and no hidden spreads.</SectionHead>
        <div className="mx-auto mt-14 grid max-w-4xl gap-4 md:grid-cols-2">
          <Price name="Private Cash" price="0.25%" unit="per withdrawal" points={["Fixed amounts from 10 to 5,000 USDG", "Private receiving addresses", "Payment links and scheduled payouts"]} to="/cash/deposit" cta="Make a deposit" />
          <Price name="Safe" price="1 USDG" unit="one time setup" points={["Withdrawal delay from 1 hour to 7 days", "Guardian alerts with one tap cancel", "Recovery words that freeze and sweep"]} to="/safe/new" cta="Create a Safe" highlight />
        </div>
      </Wrap>

      {/* trust */}
      <section className="border-t border-line">
        <Wrap className="grid gap-12 py-24 lg:grid-cols-[1fr_1.1fr]">
          <SectionHead eyebrow="Open about it" title="Check our reserves yourself.">
            Deposits are held in one public company wallet, and a tamper evident ledger records what each user is owed. The Proof page compares the two, live.
          </SectionHead>
          <Reveal delay={0.1} className="stone divide-y divide-line">
            {[["Custodial", "The operator holds the company wallet key. Read the trust model before you deposit."],
              ["Unaudited", "No security audit has been completed yet. Start with a small amount."],
              ["Quantum protection", copy.pqHonest]].map(([t, d]) => (
              <div key={t} className="p-5"><div className="font-semibold">{t}</div><p className="mt-1 text-[14px] leading-6 text-muted">{d}</p></div>
            ))}
            <div className="flex flex-wrap items-center gap-2 p-5"><span className="text-[13px] text-faint">Company wallet</span><span className="mono break-all text-ink">{COMPANY_WALLET}</span><Copy text={COMPANY_WALLET} /></div>
          </Reveal>
        </Wrap>
      </section>

      {/* final CTA */}
      <section className="relative overflow-hidden border-t border-line">
        <div aria-hidden className="absolute left-1/2 top-1/2 h-[420px] w-[720px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(closest-side,rgba(255,80,80,.22),transparent)] blur-2xl" />
        <Wrap className="relative py-28 text-center">
          <Reveal>
            <AppIcon size={96} className="mx-auto" />
            <h2 className="display-l text-grad mx-auto mt-10 max-w-2xl">Start small. Stay in control.</h2>
            <p className="body-l mx-auto mt-4 max-w-md text-muted">{brand.name} is new. Only deposit what you can afford to lose.</p>
            <div className="mt-9 flex flex-wrap justify-center gap-3">
              <Link to="/app" className="inline-flex h-12 items-center rounded-[12px] bg-ink px-6 text-[15px] font-semibold text-bg transition hover:bg-ink/90">Open the app</Link>
              <Link to="/docs/trust" className="glass inline-flex h-12 items-center rounded-[12px] px-6 text-[15px] font-semibold transition hover:bg-ink/[.08]">Read the trust model</Link>
            </div>
          </Reveal>
        </Wrap>
      </section>
    </PublicLayout>
  );
}

function Bento({ title, text, icon, to, className = "", children }: { title: string; text: string; icon: React.ReactNode; to: string; className?: string; children?: React.ReactNode }) {
  return (
    <Reveal className={className}>
      <Link to={to} className="stone group flex h-full flex-col overflow-hidden p-6 transition-colors hover:border-line-strong">
        <div className="flex items-center gap-3">{icon}<h3 className="text-[17px] font-semibold tracking-[-0.02em]">{title}</h3><span aria-hidden className="ml-auto text-faint transition-transform group-hover:translate-x-0.5 group-hover:text-ink">→</span></div>
        <p className="mt-3 text-[14px] leading-6 text-muted">{text}</p>
        {children && <div className="mt-auto pt-6">{children}</div>}
      </Link>
    </Reveal>
  );
}
const Chip = ({ children }: { children: React.ReactNode }) => <span className="rounded-full border border-line-strong bg-ink/[.03] px-3 py-1 text-[13px] text-ink">{children}</span>;

function Ring() {
  const r = 34, c = 2 * Math.PI * r;
  return (
    <div className="flex items-center gap-4">
      <svg width="84" height="84" viewBox="0 0 84 84" aria-hidden><circle cx="42" cy="42" r={r} stroke="var(--lineStrong)" strokeWidth="6" fill="none" /><circle cx="42" cy="42" r={r} stroke="#59D499" strokeWidth="6" fill="none" strokeLinecap="round" strokeDasharray={`${c * 0.62} ${c}`} transform="rotate(-90 42 42)" /></svg>
      <div><div className="text-[22px] font-semibold tracking-[-0.03em]">24 hours</div><div className="text-[13px] text-faint">default delay</div></div>
    </div>
  );
}

function Price({ name, price, unit, points, to, cta, highlight }: { name: string; price: string; unit: string; points: string[]; to: string; cta: string; highlight?: boolean }) {
  return (
    <Reveal>
      <div className={`stone relative h-full overflow-hidden p-7 ${highlight ? "border-accent/40" : ""}`}>
        {highlight && <div aria-hidden className="absolute -right-20 -top-20 h-56 w-56 rounded-full bg-[radial-gradient(closest-side,rgba(255,99,99,.25),transparent)]" />}
        <div className="relative">
          <div className="text-[15px] font-semibold">{name}</div>
          <div className="mt-4 flex items-baseline gap-2"><span className="text-[44px] font-semibold tracking-[-0.04em]">{price}</span><span className="text-[14px] text-muted">{unit}</span></div>
          <ul className="mt-6 space-y-3">{points.map((p) => <li key={p} className="flex gap-3 text-[14px] text-muted"><span aria-hidden className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />{p}</li>)}</ul>
          <Link to={to} className={`mt-8 flex h-11 items-center justify-center rounded-[10px] text-[14px] font-semibold transition ${highlight ? "bg-ink text-bg hover:bg-ink/90" : "bg-ink/[.06] text-ink hover:bg-ink/[.1]"}`}>{cta}</Link>
        </div>
      </div>
    </Reveal>
  );
}
