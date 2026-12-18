import { Link } from "react-router-dom";
import { brand } from "@pkg/shared/src/brand";
import { copy } from "@pkg/shared/src/copy";
import { Card, Eyebrow, Button, Skeleton, Addr, Badge } from "../components/ui";
import { useApi } from "../lib/api";
import { useWallet } from "../lib/wallet";
import { useNotesLock } from "../components/Shell";
import * as local from "../lib/vault";
import { denominations } from "@pkg/shared/src/tokens";
import { fmtUnits } from "../lib/format";
import { COMPANY_WALLET } from "@pkg/shared/src/params";

export default function Home() {
  const w = useWallet();
  const stats = useApi<{ shieldedDeposits: number; shieldedWithdrawals: number; safes: number; emergencySweeps: number }>("/v1/stats", 30_000);
  const safes = useApi<{ vaults: { id: string; state: string }[] }>(w.address ? `/v1/safes/${w.address}` : null);
  const unlocked = useNotesLock();
  const notes = unlocked ? local.current()!.notes.filter((n) => n.status === "unspent") : [];
  const totals = { USDG: 0n, WETH: 0n };
  for (const n of notes) { const d = denominations.find((x) => x.id === n.denomId); if (d) totals[d.symbol] += d.amount; }

  return (
    <div className="space-y-10">
      <section className="grain relative overflow-hidden rounded-[20px] border border-line bg-surface px-6 py-10 sm:px-10 sm:py-14">
        <Eyebrow>{brand.chain.name}</Eyebrow>
        <h1 className="display-xl mt-4 max-w-4xl">Private cash. A vault that <em className="italic text-accent">fights</em> back.</h1>
        <p className="body-l measure mt-5 text-muted">{brand.description}</p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Link to="/safe"><Button size="lg">Open your Safe</Button></Link>
          <Link to="/cash/send"><Button size="lg" variant="ghost">Send privately</Button></Link>
          <Link to="/simulator"><Button size="lg" variant="ghost">Try the attack simulator</Button></Link>
        </div>
      </section>

      <section className="grid gap-4 md:grid-cols-12">
        <Card className="md:col-span-5" lift>
          <Eyebrow>Your Safe</Eyebrow>
          {!w.address ? <p className="mt-3 text-muted">Connect a wallet to see your Safes.</p>
            : safes.loading ? <Skeleton className="mt-4 h-10 w-2/3" />
            : safes.data?.vaults.length ? (
              <div className="mt-3 space-y-2">
                {safes.data.vaults.map((v) => (
                  <Link key={v.id} to={`/safe/${v.id}`} className="flex items-center justify-between rounded-[10px] border border-line px-3 py-2 hover:border-line-strong">
                    <span className="mono">{v.id.slice(0, 10)}…{v.id.slice(-6)}</span><Badge tone={v.state === "frozen" ? "danger" : "safe"}>{v.state}</Badge>
                  </Link>))}
              </div>)
            : <div className="mt-3"><p className="text-muted">No Safe yet.</p><Link to="/safe/new"><Button className="mt-3" size="sm">Create your Safe</Button></Link></div>}
        </Card>
        <Card className="md:col-span-4" lift>
          <Eyebrow>Private Cash</Eyebrow>
          {!unlocked ? <div className="mt-3"><p className="text-muted">Notes are locked on this device.</p><Link to="/cash/notes"><Button className="mt-3" size="sm" variant="ghost">Unlock notes</Button></Link></div> : (
            <div className="mt-3 space-y-1">
              <div className="num-hero">{fmtUnits(totals.USDG, 6)} <span className="text-[16px] text-muted">USDG</span></div>
              <div className="mono text-muted">{fmtUnits(totals.WETH, 18)} WETH · {notes.length} unspent note{notes.length === 1 ? "" : "s"}</div>
            </div>)}
        </Card>
        <Card className="md:col-span-3" lift>
          <Eyebrow>Live, from the ledger</Eyebrow>
          {stats.loading ? <Skeleton className="mt-4 h-16" /> : stats.data ? (
            <dl className="mt-3 grid grid-cols-2 gap-3">
              {([["Safes", stats.data.safes], ["Sweeps", stats.data.emergencySweeps], ["Deposits", stats.data.shieldedDeposits], ["Withdrawals", stats.data.shieldedWithdrawals]] as const).map(([k, v]) => (
                <div key={k}><dt className="label text-faint">{k}</dt><dd className="mono text-[18px]">{v}</dd></div>))}
            </dl>) : <p className="mt-3 text-muted">Stats unavailable right now.</p>}
        </Card>
      </section>

      <section className="grid gap-4 md:grid-cols-2">
        <Card>
          <h2 className="display-m">The Safe</h2>
          <p className="mt-3 text-muted">Withdrawals wait out a delay you choose. If your wallet key is stolen, your 24 offline recovery words sign a sweep that freezes the Safe and moves everything to a fresh address. Those signatures are hash-based, so quantum computers do not break them.</p>
          <Link to="/docs/safe" className="mt-4 inline-block text-accent underline underline-offset-4">How the Safe works</Link>
        </Card>
        <Card>
          <h2 className="display-m">Private Cash</h2>
          <p className="mt-3 text-muted">Deposit a fixed amount of USDG or WETH and keep a secret note. Later, a zero-knowledge proof withdraws it to any address, or to a one-time stealth address, without revealing which deposit it was.</p>
          <p className="mt-3 text-[13px] text-faint">{copy.pqHonest}</p>
        </Card>
      </section>

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <Eyebrow>Settlement</Eyebrow>
            <p className="mt-2 measure text-muted">Off-chain ledger. Assets are held by the company wallet, whose live balances are checked against everything owed on the Proof page.</p>
          </div>
          <div className="flex items-center gap-3"><Addr a={COMPANY_WALLET} /><Link to="/proof"><Button size="sm" variant="ghost">See proof of reserves</Button></Link></div>
        </div>
      </Card>
    </div>
  );
}
