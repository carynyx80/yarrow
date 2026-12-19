import { Link } from "react-router-dom";
import { brand } from "@pkg/shared/src/brand";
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
      <section className="flex flex-wrap items-end justify-between gap-6">
        <div>
          <Eyebrow>{brand.chain.name}</Eyebrow>
          <h1 className="display-l mt-2">{w.address ? "Welcome back" : `Welcome to ${brand.name}`}</h1>
          <p className="mt-2 text-muted">Send privately, or keep savings behind a delay.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link to="/cash/deposit"><Button>Deposit</Button></Link>
          <Link to="/cash/send"><Button variant="ghost">Send privately</Button></Link>
          <Link to="/safe"><Button variant="ghost">Safe</Button></Link>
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

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-6 text-[14px] text-muted">
        <span>Settlement: company wallet <Addr a={COMPANY_WALLET} /></span>
        <span className="flex gap-4"><Link to="/how-it-works" className="hover:text-ink">How it works</Link><Link to="/proof" className="text-accent hover:underline">Proof of reserves</Link></span>
      </div>
    </div>
  );
}
