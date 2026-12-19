import { Link } from "react-router-dom";
import { motion, useReducedMotion } from "motion/react";
import { brand } from "@pkg/shared/src/brand";
import { copy } from "@pkg/shared/src/copy";
import { COMPANY_WALLET } from "@pkg/shared/src/params";
import { denominations } from "@pkg/shared/src/tokens";
import { PublicLayout } from "../components/PublicLayout";
import { Button, Copy } from "../components/ui";
import { HeroArt, PoolArt, SafeDelayArt, RecoveryArt, ReservesArt, WithdrawArt } from "../components/illustrations";
import { useApi } from "../lib/api";
import { ScrollStory } from "../components/ScrollStory";

type Stats = { shieldedDeposits: number; shieldedWithdrawals: number; safes: number; emergencySweeps: number };

function Reveal({ children, delay = 0, className = "" }: { children: React.ReactNode; delay?: number; className?: string }) {
  const reduce = useReducedMotion();
  return (
    <motion.div className={className} initial={reduce ? false : { opacity: 0, y: 16 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: "-60px" }}
      transition={{ duration: 0.6, delay, ease: [0.2, 0.8, 0.2, 1] }}>{children}</motion.div>
  );
}

export default function Landing() {
  const stats = useApi<Stats>("/v1/stats", 60_000);
  const usdg = denominations.filter((d) => d.symbol === "USDG").map((d) => d.label).join(" · ");
  const weth = denominations.filter((d) => d.symbol === "WETH").map((d) => d.label).join(" · ");
  return (
    <PublicLayout>
      {/* hero */}
      <section className="grain relative overflow-hidden border-b border-line">
        <div className="mx-auto grid max-w-[1200px] items-center gap-10 px-4 py-14 sm:px-6 md:py-20 lg:grid-cols-[1.05fr_1fr] lg:px-10">
          <Reveal>
            <div className="eyebrow">{brand.chain.name}</div>
            <h1 className="display-xl mt-4">Private cash. A vault that <em className="italic text-accent">fights</em> back.</h1>
            <p className="body-l measure mt-6 text-muted">{brand.description}</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link to="/app"><Button size="lg">Open the app</Button></Link>
              <Link to="/how-it-works"><Button size="lg" variant="ghost">How it works</Button></Link>
            </div>
            <p className="mt-6 max-w-xl text-[13px] leading-5 text-faint">{copy.modeBanner}</p>
          </Reveal>
          <Reveal delay={0.1}><HeroArt /></Reveal>
        </div>
      </section>

      {/* live numbers */}
      <section className="border-b border-line bg-surface/50">
        <div className="mx-auto grid max-w-[1200px] grid-cols-2 gap-px px-4 sm:px-6 md:grid-cols-4 lg:px-10">
          {([["Safes created", stats.data?.safes], ["Shielded deposits", stats.data?.shieldedDeposits], ["Private withdrawals", stats.data?.shieldedWithdrawals], ["Emergency sweeps", stats.data?.emergencySweeps]] as const).map(([l, v]) => (
            <div key={l} className="py-8">
              <div className="font-mono text-ink" style={{ fontSize: 30, lineHeight: "36px" }}>{v ?? "—"}</div>
              <div className="mt-1 text-[13px] text-muted">{l}</div>
            </div>
          ))}
        </div>
        <p className="mx-auto max-w-[1200px] px-4 pb-6 text-[12px] text-faint sm:px-6 lg:px-10">Counts read live from the ledger.</p>
      </section>

      {/* scroll-driven film */}
      <ScrollStory />

      {/* two products */}
      <section className="mx-auto max-w-[1200px] px-4 py-20 sm:px-6 lg:px-10">
        <Reveal><div className="eyebrow">Two tools</div><h2 className="display-l mt-3 max-w-2xl">Spend quietly. Save behind a delay.</h2></Reveal>
        <div className="mt-12 grid gap-6 lg:grid-cols-2">
          <Reveal className="stone overflow-hidden">
            <div className="border-b border-line bg-bg/40 p-4"><PoolArt /></div>
            <div className="p-6 sm:p-8">
              <div className="eyebrow">Private Cash</div>
              <h3 className="display-m mt-2">Fixed-size notes, zero-knowledge withdrawals</h3>
              <p className="mt-3 text-muted">Deposit a fixed amount, keep the note in your browser, and later withdraw to a fresh address with a proof that reveals nothing about which deposit was yours.</p>
              <dl className="mt-5 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-[14px]">
                <dt className="text-faint">USDG</dt><dd className="mono">{usdg}</dd>
                <dt className="text-faint">WETH</dt><dd className="mono">{weth}</dd>
                <dt className="text-faint">Fee</dt><dd>0.25% on withdrawal</dd>
              </dl>
              <div className="mt-6 flex flex-wrap gap-3"><Link to="/cash/deposit"><Button>Deposit</Button></Link><Link to="/cash/send"><Button variant="ghost">Send privately</Button></Link></div>
            </div>
          </Reveal>
          <Reveal className="stone overflow-hidden" delay={0.08}>
            <div className="border-b border-line bg-bg/40 p-4"><SafeDelayArt /></div>
            <div className="p-6 sm:p-8">
              <div className="eyebrow">The Safe</div>
              <h3 className="display-m mt-2">Every withdrawal waits. You can always stop it.</h3>
              <p className="mt-3 text-muted">Withdrawals from a Safe are signed by your wallet, then wait out a delay you choose before they pay. If your wallet key is stolen, you see it coming and cancel, or freeze and sweep with your recovery key.</p>
              <dl className="mt-5 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-[14px]">
                <dt className="text-faint">Delay</dt><dd>1 hour to 7 days (default 24 hours)</dd>
                <dt className="text-faint">Recovery</dt><dd>24 words, hash-based (WOTS+) signatures</dd>
                <dt className="text-faint">Setup</dt><dd>1 USDG</dd>
              </dl>
              <div className="mt-6 flex flex-wrap gap-3"><Link to="/safe/new"><Button>Create a Safe</Button></Link><Link to="/simulator"><Button variant="ghost">Try the attack simulator</Button></Link></div>
            </div>
          </Reveal>
        </div>
      </section>

      {/* feature rows */}
      <section className="border-y border-line bg-surface/40">
        <div className="mx-auto max-w-[1200px] space-y-20 px-4 py-20 sm:px-6 lg:px-10">
          <Feature eyebrow="Withdraw" title="A proof, not a paper trail" art={<WithdrawArt />}>
            Your browser builds a Groth16 proof that you hold an unspent note in the pool. The server checks the proof and marks the note spent, without learning which deposit it was. The proving files are pinned by hash and checked before every proof.
          </Feature>
          <Feature eyebrow="Recover" title="A recovery key built for the long run" art={<RecoveryArt />} flip>
            {copy.pqHonest} Your 24 recovery words never touch our server. They sign a freeze-and-sweep that sends everything in the Safe to your backup address.
          </Feature>
          <Feature eyebrow="Verify" title="Check our reserves yourself" art={<ReservesArt />}>
            {brand.name} is custodial in this mode: deposits sit in one company wallet and a hash-chained ledger records who is owed what. The Proof page compares the wallet's on-chain balances with everything owed, live.
            <span className="mt-4 flex flex-wrap items-center gap-2"><span className="mono-s text-faint">Company wallet</span><span className="mono-s break-all text-ink">{COMPANY_WALLET}</span><Copy text={COMPANY_WALLET} /></span>
          </Feature>
        </div>
      </section>

      {/* CTA */}
      <section className="mx-auto max-w-[1200px] px-4 py-20 text-center sm:px-6 lg:px-10">
        <Reveal>
          <h2 className="display-l mx-auto max-w-2xl">Start with a small amount. Read the trust model first.</h2>
          <p className="body-l mx-auto mt-4 max-w-xl text-muted">{brand.name} is new and unaudited. Only deposit what you can afford to lose.</p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <Link to="/app"><Button size="lg">Open the app</Button></Link>
            <Link to="/docs/trust"><Button size="lg" variant="ghost">Read the trust model</Button></Link>
          </div>
        </Reveal>
      </section>
    </PublicLayout>
  );
}

function Feature({ eyebrow, title, art, flip, children }: { eyebrow: string; title: string; art: React.ReactNode; flip?: boolean; children: React.ReactNode }) {
  return (
    <div className="grid items-center gap-10 lg:grid-cols-2">
      <Reveal className={flip ? "lg:order-2" : ""}><div className="stone p-4">{art}</div></Reveal>
      <Reveal delay={0.08}>
        <div className="eyebrow">{eyebrow}</div>
        <h3 className="display-l mt-3">{title}</h3>
        <p className="body-l mt-4 text-muted">{children}</p>
      </Reveal>
    </div>
  );
}
