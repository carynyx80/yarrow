import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { PageHeader, Card, Button, Badge, Empty, ErrorState, LoadingRows, TxLink, useToast } from "../components/ui";
import { api, type ApiErr } from "../lib/api";
import { useWallet } from "../lib/wallet";
import { fmtUnits, short } from "../lib/format";
import { marketAuth, priceLabel, type Agent, type Order } from "../lib/market";

export default function MarketMine() {
  const w = useWallet();
  const toast = useToast();
  const [auth, setAuth] = useState<{ authorization: string } | null>(null);
  const [data, setData] = useState<{ agents: Agent[]; sales: Order[]; orders: Order[] } | null>(null);
  const [err, setErr] = useState<ApiErr | Error | null>(null);
  const usdg = (raw: string) => fmtUnits(raw, 6, 2);

  const load = async (a: { authorization: string }) => {
    try {
      const [ag, s, o] = await Promise.all([
        api<{ agents: Agent[] }>("/v1/market/me/agents", { headers: a }), api<{ sales: Order[] }>("/v1/market/me/sales", { headers: a }), api<{ orders: Order[] }>("/v1/market/me/orders", { headers: a }),
      ]);
      setData({ agents: ag.agents, sales: s.sales, orders: o.orders });
    } catch (e) { setErr(e as ApiErr); }
  };
  const signIn = async () => {
    try { const addr = w.address ?? (await w.connect()); const a = await marketAuth(addr, w.signMessage); setAuth(a); await load(a); }
    catch (e) { setErr(e as Error); }
  };
  useEffect(() => { setAuth(null); setData(null); }, [w.address]);

  const toggle = async (a: Agent) => {
    try { await api(`/v1/market/agents/${a.id}/listing`, { method: "POST", headers: auth!, json: { listed: a.status !== "live" } }); await load(auth!); }
    catch (e) { toast({ text: (e as Error).message, tone: "danger" }); }
  };

  if (!auth) return (
    <div className="space-y-6">
      <PageHeader eyebrow="Marketplace" title="My agents and orders" />
      <Empty title="Sign in with your wallet" action={<Button onClick={signIn}>{w.address ? "Sign in" : "Connect and sign in"}</Button>}>Signing a message proves you own the address. It costs nothing and sends no transaction.</Empty>
      <ErrorState error={err} />
    </div>
  );
  if (!data) return err ? <ErrorState error={err} /> : <LoadingRows n={4} />;
  const earned = data.sales.reduce((s, o) => s + BigInt(o.amount) - BigInt(o.fee), 0n);

  return (
    <div className="space-y-8">
      <PageHeader eyebrow="Marketplace" title="My agents and orders" actions={<Link to="/market/publish"><Button>Publish an agent</Button></Link>} />

      <section className="space-y-3">
        <div className="flex items-end justify-between"><h2 className="text-[18px] font-semibold">Published</h2>
          <div className="text-[13px] text-muted">{data.sales.length} paid order{data.sales.length === 1 ? "" : "s"}, <span className="mono">{usdg(earned.toString())} USDG</span> paid to you on-chain</div></div>
        {!data.agents.length ? <Empty title="Nothing published yet." /> : data.agents.map((a) => (
          <Card key={a.id}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0"><Link to={`/market/${a.id}`} className="font-semibold hover:text-accent">{a.name}</Link>
                <div className="text-[13px] text-muted">{priceLabel(a, usdg)}, {a.paidOrders} paid</div></div>
              <div className="flex items-center gap-2">
                <Badge tone={a.status === "live" ? "safe" : a.status === "paused" ? "warn" : "danger"}>{a.status}</Badge>
                <Link to={`/market/edit/${a.id}`}><Button size="sm" variant="ghost">Edit</Button></Link>
                {a.status !== "delisted" && <Button size="sm" variant="ghost" onClick={() => toggle(a)}>{a.status === "live" ? "Pause" : "Go live"}</Button>}
              </div>
            </div>
            {a.status === "delisted" && <p className="mt-2 text-[13px] text-danger">Removed by the operator: {a.delistedReason}</p>}
          </Card>
        ))}
      </section>

      <section className="space-y-3">
        <h2 className="text-[18px] font-semibold">Bought</h2>
        {!data.orders.filter((o) => o.status === "paid").length ? <Empty title="No purchases yet." action={<Link to="/market"><Button variant="ghost">Browse agents</Button></Link>} /> : (
          <Card className="!p-0"><ul className="divide-y divide-line">{data.orders.filter((o) => o.status === "paid").map((o) => (
            <li key={o.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
              <div><Link to={`/market/${o.agentId}`} className="font-semibold hover:text-accent">{o.agentName}</Link>
                <div className="text-[13px] text-muted"><span className="mono">{usdg(o.amount)} USDG</span>{o.periodEnd ? `, until ${new Date(o.periodEnd).toLocaleDateString()}` : ", lifetime"}</div></div>
              <TxLink h={o.txHash} />
            </li>))}</ul></Card>
        )}
      </section>

      {data.sales.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-[18px] font-semibold">Sales</h2>
          <Card className="!p-0"><ul className="divide-y divide-line">{data.sales.map((o) => (
            <li key={o.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 text-[14px]">
              <span>{o.agentName} <span className="text-faint">from</span> <span className="mono">{short(o.buyer)}</span></span>
              <span className="mono">+{usdg((BigInt(o.amount) - BigInt(o.fee)).toString())} USDG</span>
              <TxLink h={o.txHash} />
            </li>))}</ul></Card>
        </section>
      )}
    </div>
  );
}
