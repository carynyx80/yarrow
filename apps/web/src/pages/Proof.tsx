import { PageHeader, Card, Eyebrow, Addr, Badge, LoadingRows, ErrorState, HashBlock } from "../components/ui";
import { useApi } from "../lib/api";
import { fmtUnits } from "../lib/format";
import { denylist } from "@pkg/shared/src/denylist";

type ProofData = {
  companyWallet: string; legacyWallets?: string[]; mode: string; autoPayout: boolean; solvent: boolean;
  ledger: { ok: boolean; count: number; head: string };
  reserves: { symbol: string; address: string; decimals: number; held: string | null; owed: string; covered: boolean | null }[];
  pool: { denomId: number; symbol: string; label: string; deposits: number; withdrawals: number; anonymitySet: number; lastRoot: string }[];
  payouts: Record<string, number>; audit: string | null;
};

export default function Proof() {
  const p = useApi<ProofData>("/v1/proof", 30_000);
  return (
    <div>
      <PageHeader eyebrow="Transparency" title="Proof">Everything on this page is read live: balances from {""}Robinhood Chain, obligations from the ledger. Nothing here is typed in by hand.</PageHeader>
      {p.loading && <LoadingRows n={5} />}
      <ErrorState error={p.error} retry={p.reload} />
      {p.data && (
        <div className="space-y-6">
          <div className="grid gap-4 md:grid-cols-3">
            <Card><Eyebrow>Reserves cover ledger</Eyebrow><div className="mt-3 flex items-center gap-3"><span className="display-m">{p.data.solvent ? "Yes" : "No"}</span><Badge tone={p.data.solvent ? "safe" : "danger"}>{p.data.solvent ? "covered" : "shortfall"}</Badge></div><p className="mt-2 text-[13px] text-faint">Company wallet balance ≥ shielded notes outstanding + Safe balances + unclaimed stealth credits + unpaid payouts, per asset.</p></Card>
            <Card><Eyebrow>Ledger hash chain</Eyebrow><div className="mt-3 flex items-center gap-3"><span className="mono text-[18px]">{p.data.ledger.count}</span><span className="text-muted">entries</span><Badge tone={p.data.ledger.ok ? "safe" : "danger"}>{p.data.ledger.ok ? "intact" : "broken"}</Badge></div><div className="mt-2"><HashBlock h={p.data.ledger.head} /></div></Card>
            <Card><Eyebrow>Company wallet</Eyebrow><div className="mt-3"><Addr a={p.data.companyWallet} /></div>{p.data.legacyWallets?.length ? <p className="mt-2 text-[13px] text-faint">Reserves also include the earlier company wallet{p.data.legacyWallets.length > 1 ? "s" : ""} {p.data.legacyWallets.map((w: string) => <Addr key={w} a={w} />)}</p> : null}<p className="mt-2 text-[13px] text-faint">Payouts: {p.data.autoPayout ? "sent automatically" : "sent by the operator"}. {Object.entries(p.data.payouts).map(([k, v]) => `${v} ${k.replace("_", " ")}`).join(", ") || "None yet."}</p></Card>
          </div>

          <Card>
            <Eyebrow>Reserves by asset</Eyebrow>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[520px] text-left">
                <thead><tr className="label text-faint"><th className="py-2 font-medium">Asset</th><th className="py-2 text-right font-medium">Held on chain</th><th className="py-2 text-right font-medium">Owed by ledger</th><th className="py-2 text-right font-medium">Status</th></tr></thead>
                <tbody>{p.data.reserves.map((r) => (
                  <tr key={r.address} className="border-t border-line">
                    <td className="py-3 font-semibold">{r.symbol}</td>
                    <td className="mono py-3 text-right">{r.held === null ? "Unavailable" : fmtUnits(r.held, r.decimals)}</td>
                    <td className="mono py-3 text-right">{fmtUnits(r.owed, r.decimals)}</td>
                    <td className="py-3 text-right"><Badge tone={r.covered === false ? "danger" : "safe"}>{r.covered === false ? "short" : "ok"}</Badge></td>
                  </tr>))}</tbody>
              </table>
            </div>
          </Card>

          <Card>
            <Eyebrow>Private Cash pools</Eyebrow>
            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              {p.data.pool.map((d) => (
                <div key={d.denomId} className="rounded-[10px] border border-line p-3">
                  <div className="mono">{d.label} <span className="text-faint">{d.symbol}</span></div>
                  <div className="mono-s mt-1 text-muted">{d.deposits} deposits, {d.withdrawals} withdrawals</div>
                </div>))}
            </div>
            <p className="mt-4 text-[13px] text-faint">Proof soundness depends on the trusted setup. This setup was run by the operator (two contributions per phase plus a public beacon), not a multi-party ceremony. <a className="underline" href="/zk/verification_key.json">Verification key</a> and <a className="underline" href="/docs/security">Details</a></p>
          </Card>

          <div className="grid gap-4 md:grid-cols-2">
            <Card><Eyebrow>Audit</Eyebrow><p className="mt-3 text-muted">{p.data.audit ? <a href={p.data.audit} className="underline">Audit report</a> : "Unaudited. No audit report exists yet."}</p></Card>
            <Card><Eyebrow>Denied tokens</Eyebrow><ul className="mt-3 space-y-1">{denylist.map((d) => <li key={d.address} className="flex flex-wrap items-center gap-2 text-[13px]"><Addr a={d.address} /><span className="text-faint">{d.reason}</span></li>)}</ul></Card>
          </div>
          <Card><Eyebrow>Token</Eyebrow><p className="mt-3 text-muted">No token has launched. Supply, burns and liquidity locks will appear here only when they exist on chain.</p></Card>
        </div>
      )}
    </div>
  );
}
