import { Link } from "react-router-dom";
import { motion, useReducedMotion } from "motion/react";
import { copy } from "@pkg/shared/src/copy";
import { COMPANY_WALLET } from "@pkg/shared/src/params";
import { PublicLayout } from "../components/PublicLayout";
import { Button, Badge } from "../components/ui";
import { DepositArt, NoteArt, PoolArt, WithdrawArt, SafeDelayArt, RecoveryArt, ReservesArt } from "../components/illustrations";

type Step = { n: string; title: string; art: React.ReactNode; body: string[]; link?: [string, string] };

const CASH: Step[] = [
  { n: "01", title: "Deposit a fixed amount", art: <DepositArt />, link: ["/cash/deposit", "Make a deposit"], body: [
    "Pick an amount, from 10 to 5,000 USDG or 0.01 to 1 WETH. Your browser creates a secret note and sends the transfer from your wallet to the company wallet.",
    "The transfer carries a short private tag that links it to your note. Yarrow reads the transaction on Robinhood Chain, checks the amount and the tag, and only then adds your deposit to the pool.",
  ] },
  { n: "02", title: "Your note stays with you", art: <NoteArt />, link: ["/cash/notes", "See your notes"], body: [
    "The note is the only key to that deposit. It is stored in this browser, encrypted with a passphrase only you know, and locks itself after 15 minutes without use.",
    copy.noteBearer,
  ] },
  { n: "03", title: "Your deposit joins the crowd", art: <PoolArt />, body: [
    "Each pool holds deposits of one size only, so no amount stands out. The more deposits a pool holds, the more cover each one gets.",
    "Waiting before you withdraw, and letting other deposits land in between, makes the link between your deposit and your withdrawal harder to guess.",
  ] },
  { n: "04", title: "Withdraw with a proof", art: <WithdrawArt />, link: ["/cash/send", "Send privately"], body: [
    "To withdraw, your browser proves that it holds an unspent note in the pool, and names the address to pay. Yarrow checks the proof without learning which deposit it came from.",
    "The note is then marked as spent, so it can never be used twice. You can also pay to a private receiving address, so the receiver's main address never appears.",
  ] },
];

const SAFE: Step[] = [
  { n: "01", title: "Request, wait, execute", art: <SafeDelayArt />, link: ["/safe/new", "Create a Safe"], body: [
    "A Safe holds your funds behind a delay you choose, from 1 hour to 7 days. Every withdrawal is signed by your wallet and then waits out that delay before it pays.",
    "While a request is waiting you can cancel it with one tap from the alert. Shortening the delay itself takes 48 hours, so a thief cannot simply remove it.",
  ] },
  { n: "02", title: "Freeze and sweep with your recovery key", art: <RecoveryArt />, link: ["/simulator", "Try the attack simulator"], body: [
    "When you create a Safe you get 24 recovery words. Write them down and keep them offline. They are the master key to your Safe.",
    "If something looks wrong, use those words to freeze the Safe. Every pending request is cancelled and everything is sent to your backup address. Afterwards you set up a fresh recovery key.",
  ] },
];

function StepRow({ s, i }: { s: Step; i: number }) {
  const reduce = useReducedMotion();
  return (
    <motion.article initial={reduce ? false : { opacity: 0, y: 18 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: "-60px" }} transition={{ duration: 0.6, ease: [0.2, 0.8, 0.2, 1] }}
      className="grid items-center gap-8 lg:grid-cols-2 lg:gap-14">
      <div className={`stone p-4 ${i % 2 ? "lg:order-2" : ""}`}>{s.art}</div>
      <div>
        <div className="mono text-[13px] text-accent">{s.n}</div>
        <h3 className="display-l mt-2">{s.title}</h3>
        <div className="mt-4 space-y-4">{s.body.map((p) => <p key={p} className="body-l text-muted">{p}</p>)}</div>
        {s.link && <Link to={s.link[0]} className="mt-6 inline-block"><Button variant="ghost">{s.link[1]}</Button></Link>}
      </div>
    </motion.article>
  );
}

export default function HowItWorks() {
  return (
    <PublicLayout title="How it works">
      <section className="grain border-b border-line">
        <div className="mx-auto max-w-[1200px] px-4 py-16 sm:px-6 md:py-20 lg:px-10">
          <div className="eyebrow">How it works</div>
          <h1 className="display-xl mt-4 max-w-4xl">Two tools, one honest ledger.</h1>
          <p className="body-l measure mt-6 text-muted">Private Cash hides the link between where money comes from and where it goes. The Safe puts time between a stolen key and your savings. Both run on Robinhood Chain.</p>
          <nav className="mt-8 flex flex-wrap gap-2" aria-label="On this page">
            <a href="#cash" className="rounded-full border border-line px-4 py-2 text-[14px] text-muted hover:border-line-strong hover:text-ink">Private Cash</a>
            <a href="#safe" className="rounded-full border border-line px-4 py-2 text-[14px] text-muted hover:border-line-strong hover:text-ink">The Safe</a>
            <a href="#trust" className="rounded-full border border-line px-4 py-2 text-[14px] text-muted hover:border-line-strong hover:text-ink">What you trust</a>
          </nav>
        </div>
      </section>

      <section id="cash" className="mx-auto max-w-[1200px] scroll-mt-20 px-4 py-20 sm:px-6 lg:px-10">
        <div className="eyebrow">Private Cash</div>
        <h2 className="display-l mt-3 max-w-2xl">Private payments in four steps</h2>
        <div className="mt-14 space-y-24">{CASH.map((s, i) => <StepRow key={s.n} s={s} i={i} />)}</div>
      </section>

      <section id="safe" className="scroll-mt-20 border-y border-line bg-surface/40">
        <div className="mx-auto max-w-[1200px] px-4 py-20 sm:px-6 lg:px-10">
          <div className="eyebrow">The Safe</div>
          <h2 className="display-l mt-3 max-w-2xl">Time is the security feature</h2>
          <div className="mt-14 space-y-24">{SAFE.map((s, i) => <StepRow key={s.n} s={s} i={i} />)}</div>
        </div>
      </section>

      <section id="trust" className="mx-auto max-w-[1200px] scroll-mt-20 px-4 py-20 sm:px-6 lg:px-10">
        <div className="grid items-center gap-10 lg:grid-cols-2 lg:gap-14">
          <div className="stone p-4"><ReservesArt /></div>
          <div>
            <div className="eyebrow">What you trust</div>
            <h2 className="display-l mt-3">Custodial, and open about it</h2>
            <div className="mt-4 space-y-4">
              <p className="body-l text-muted">{copy.modeBanner}</p>
              <p className="body-l text-muted">Payouts are sent from the company wallet <span className="mono-s break-all text-ink">{COMPANY_WALLET}</span>. Every ledger entry is tamper evident, and the Proof page compares what the wallet holds with everything owed.</p>
              <p className="body-l text-muted">{copy.pqHonest}</p>
            </div>
            <div className="mt-6 flex flex-wrap gap-2"><Badge tone="warn">Unaudited</Badge><Badge>Custodial</Badge><Badge tone="info">Robinhood Chain</Badge></div>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link to="/proof"><Button>See live reserves</Button></Link>
              <Link to="/docs/trust"><Button variant="ghost">Full trust model</Button></Link>
              <Link to="/docs/risk"><Button variant="ghost">Risks</Button></Link>
            </div>
          </div>
        </div>
      </section>

      <section className="border-t border-line">
        <div className="mx-auto flex max-w-[1200px] flex-col items-start justify-between gap-6 px-4 py-14 sm:px-6 md:flex-row md:items-center lg:px-10">
          <h2 className="display-m max-w-xl">Ready to try it with a small amount?</h2>
          <Link to="/app"><Button size="lg">Open the app</Button></Link>
        </div>
      </section>
    </PublicLayout>
  );
}
