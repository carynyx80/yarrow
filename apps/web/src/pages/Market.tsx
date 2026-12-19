import { useState } from "react";
import { brand } from "@pkg/shared/src/brand";
import { Link } from "react-router-dom";
import { PageHeader, Card, Button, Badge, Empty, ErrorState, LoadingRows } from "../components/ui";
import { useApi } from "../lib/api";
import { fmtUnits, short } from "../lib/format";
import { priceLabel, type Agent } from "../lib/market";

type Stats = { paidOrders: number; volume: string; paidToExperts: string; liveAgents: number; experts: number; splitter: string | null };
const TABS = [{ k: "", l: "All" }, { k: "automation", l: "Safe automations" }, { k: "assistant", l: "AI assistants" }] as const;

export default function Market() {
  const [kind, setKind] = useState<string>("");
  const s = useApi<Stats>("/v1/market/stats", 30_000);
  const r = useApi<{ agents: Agent[] }>(`/v1/market/agents${kind ? `?kind=${kind}` : ""}`);
  const usdg = (raw: string) => fmtUnits(raw, 6, 2);
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Marketplace" title="Agents built by experts"
        actions={<><Link to="/market/me"><Button variant="ghost">My agents and orders</Button></Link><Link to="/market/publish"><Button>Publish an agent</Button></Link></>}>
        Safe automations watch your withdrawals and can cancel or alert, never move funds. AI assistants answer questions in the expert's own style.
        Anyone can publish. Payments split on-chain: 90% to the expert, 10% to {brand.name}.
      </PageHeader>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          { l: "Paid orders", v: s.data ? String(s.data.paidOrders) : "…" },
          { l: "Paid volume", v: s.data ? `${usdg(s.data.volume)} USDG` : "…" },
          { l: "Live agents", v: s.data ? String(s.data.liveAgents) : "…" },
          { l: "Experts", v: s.data ? String(s.data.experts) : "…" },
        ].map((x) => (
          <Card key={x.l} className="!p-4"><div className="label text-faint">{x.l}</div><div className="mono mt-1 text-[20px]">{x.v}</div></Card>
        ))}
      </div>
      <p className="text-[13px] text-faint">
        Counted only from payments confirmed on-chain through the revenue contract{s.data?.splitter ? <> at <span className="mono">{short(s.data.splitter)}</span></> : " (not deployed yet, so payments are not open)"}.
      </p>

      <div className="flex gap-2" role="tablist">
        {TABS.map((t) => (
          <button key={t.k} role="tab" aria-selected={kind === t.k} onClick={() => setKind(t.k)}
            className={`h-9 rounded-full border px-4 text-[13px] font-semibold transition ${kind === t.k ? "border-accent bg-accent/10 text-accent" : "border-line text-muted hover:text-ink"}`}>{t.l}</button>
        ))}
      </div>

      {r.loading ? <LoadingRows n={4} /> : r.error ? <ErrorState error={r.error} retry={r.reload} /> : !r.data?.agents.length ? (
        <Empty title="No agents here yet." action={<Link to="/market/publish"><Button>Publish the first one</Button></Link>}>Experts publish automations and assistants here. It goes live as soon as you publish.</Empty>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {r.data.agents.map((a) => (
            <Link key={a.id} to={`/market/${a.id}`} className="block">
              <Card lift className="h-full">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <Badge tone={a.kind === "automation" ? "info" : "accent"}>{a.kind === "automation" ? "Safe automation" : "AI assistant"}</Badge>
                    <h3 className="mt-3 truncate text-[18px] font-semibold">{a.name}</h3>
                    <p className="mt-1 line-clamp-2 text-[14px] text-muted">{a.tagline}</p>
                  </div>
                  <div className="shrink-0 text-right"><div className="mono text-[15px]">{priceLabel(a, usdg)}</div></div>
                </div>
                <div className="mt-4 flex items-center gap-4 text-[12px] text-faint">
                  <span>by <span className="mono">{short(a.expert)}</span></span>
                  <span>{a.paidOrders} paid order{a.paidOrders === 1 ? "" : "s"}</span>
                  {a.kind === "automation" && <span>{a.installs} Safe{a.installs === 1 ? "" : "s"}</span>}
                </div>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
