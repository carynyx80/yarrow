import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { assetByAddress } from "@pkg/shared/src/tokens";
import { brand } from "@pkg/shared/src/brand";
import { splitOf } from "@pkg/shared/src/market";
import { PageHeader, Card, Button, Badge, ErrorState, LoadingRows, Textarea, Step, TxLink, useToast } from "../components/ui";
import { api, useApi, type ApiErr } from "../lib/api";
import { useWallet } from "../lib/wallet";
import { fmtUnits, fmtAsset, short } from "../lib/format";
import { ownerAction } from "../lib/safeOps";
import { marketAuth, payOrder, priceLabel, describeRule, type Agent, type MarketConfig, type Order } from "../lib/market";

type Msg = { role: "user" | "assistant"; content: string };

export default function MarketAgent() {
  const { id = "" } = useParams();
  const w = useWallet();
  const toast = useToast();
  const [auth, setAuth] = useState<{ authorization: string } | null>(null);
  const [agent, setAgent] = useState<Agent | null>(null);
  const [err, setErr] = useState<ApiErr | Error | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const cfg = useApi<MarketConfig>("/v1/market/config");
  const usdg = (raw: string) => fmtUnits(raw, 6, 2);

  const load = async (a = auth) => {
    try {
      setAgent(await api<Agent>(`/v1/market/agents/${id}`, a ? { headers: a } : undefined));
      if (a) setOrders((await api<{ orders: Order[] }>("/v1/market/me/orders", { headers: a })).orders.filter((o) => o.agentId === id));
    } catch (e) { setErr(e as ApiErr); }
  };
  useEffect(() => { load(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  const signIn = async () => {
    const addr = w.address ?? (await w.connect());
    const a = await marketAuth(addr, w.signMessage);
    setAuth(a); await load(a);
    return { a, addr };
  };

  if (err && !agent) return <ErrorState error={err} />;
  if (!agent) return <LoadingRows n={4} />;
  const free = BigInt(agent.price) === 0n;
  const mine = !!w.address && w.address === agent.expert;
  const active = orders.find((o) => o.status === "paid" && (o.billing === "once" || (o.periodEnd && Date.parse(o.periodEnd) > Date.now())));
  const access = free || mine || !!active;

  return (
    <div className="space-y-6">
      <PageHeader eyebrow={agent.kind === "automation" ? "Safe automation" : "AI assistant"} title={agent.name}
        actions={mine ? <Link to={`/market/edit/${agent.id}`}><Button variant="ghost">Edit</Button></Link> : undefined}>
        {agent.tagline}
      </PageHeader>
      {agent.status !== "live" && <Card><Badge tone="warn">{agent.status}</Badge> <span className="ml-2 text-[14px] text-muted">{agent.status === "delisted" ? `Removed by the operator: ${agent.delistedReason}` : "Paused by the expert. Only you can see it."}</span></Card>}

      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <div className="space-y-6">
          <Card>
            <div className="eyebrow">About</div>
            <p className="mt-3 whitespace-pre-wrap text-[15px] leading-7 text-muted">{agent.description}</p>
            <div className="mt-4 flex gap-4 text-[13px] text-faint"><span>Published by <span className="mono">{short(agent.expert)}</span></span><span>{agent.paidOrders} paid order{agent.paidOrders === 1 ? "" : "s"}</span></div>
          </Card>
          {agent.kind === "automation" && agent.config?.rules && (
            <Card>
              <div className="eyebrow">Exactly what it does</div>
              <ol className="mt-3 space-y-2">
                {agent.config.rules.map((r, i) => (
                  <li key={i} className="flex gap-3 text-[14px]"><span className="mono text-faint">{i + 1}.</span>
                    <span>{describeRule(r, fmtAsset, (a) => assetByAddress(a)?.symbol ?? short(a))}{r.notTo && <span className="mono-s mt-1 block text-faint">{r.notTo.map(short).join(", ")}</span>}</span></li>
                ))}
              </ol>
              <p className="mt-4 text-[13px] text-faint">Automations run on every new withdrawal request from a Safe they are added to. They can only cancel a request or send an alert to your guardian channels. They cannot move funds.</p>
            </Card>
          )}
          {agent.kind === "assistant" && (access && auth ? <Chat agent={agent} auth={auth} available={!!cfg.data?.assistants} /> :
            <Card><div className="eyebrow">Chat</div><p className="mt-2 text-[14px] text-muted">{access ? "Sign in with your wallet to open the chat." : "Buy this assistant to chat with it."}</p>
              {access && <Button className="mt-4" onClick={() => signIn().catch((e) => toast({ text: e.message, tone: "danger" }))}>Sign in</Button>}</Card>)}
          {agent.kind === "automation" && access && <AddToSafe agent={agent} />}
        </div>

        <div className="space-y-4">
          <Card>
            <div className="label text-faint">Price</div>
            <div className="mono mt-1 text-[24px]">{priceLabel(agent, usdg)}</div>
            {!free && <p className="mt-2 text-[13px] text-faint">Paid on-chain in USDG. The revenue contract sends {usdg(splitOf(BigInt(agent.price)).expert.toString())} USDG to the expert and the rest to {brand.name} in the same transaction.</p>}
            {active ? (
              <div className="mt-4"><Badge tone="safe">Paid</Badge><span className="ml-2 text-[13px] text-muted">{active.billing === "monthly" && active.periodEnd ? `until ${new Date(active.periodEnd).toLocaleDateString()}` : "lifetime access"}</span>
                <div className="mt-2 text-[13px]"><TxLink h={active.txHash} /></div></div>
            ) : free ? <p className="mt-4 text-[14px] text-muted">Free to use.</p>
              : mine ? <p className="mt-4 text-[14px] text-muted">This is your agent.</p>
              : <Buy agent={agent} cfg={cfg.data} getAuth={async () => auth ? { a: auth, addr: w.address! } : signIn()} onPaid={() => load()} />}
          </Card>
        </div>
      </div>
    </div>
  );
}

function Buy({ agent, cfg, getAuth, onPaid }: { agent: Agent; cfg: MarketConfig | null; getAuth: () => Promise<{ a: { authorization: string }; addr: string }>; onPaid: () => void }) {
  const w = useWallet();
  const toast = useToast();
  const [step, setStep] = useState<null | "order" | "approve" | "pay" | "confirm" | "done">(null);
  const [error, setError] = useState<string | null>(null);
  const [tx, setTx] = useState<string | null>(null);
  if (!cfg?.splitter) return <p className="mt-4 text-[14px] text-muted">Payments open once the revenue contract is deployed.</p>;
  const buy = async () => {
    setError(null);
    try {
      const { a, addr } = await getAuth();
      setStep("order");
      const o = await api<{ orderId: string; splitter: string; token: string; expert: string; amount: string }>("/v1/market/orders", { method: "POST", headers: a, json: { agentId: agent.id } });
      const h = await payOrder(o, addr, w.sendTx, setStep);
      setTx(h);
      // The node can lag a block behind the wallet; retry the confirm briefly.
      for (let i = 0; ; i++) {
        try { await api(`/v1/market/orders/${o.orderId}/confirm`, { method: "POST", headers: a, json: { txHash: h } }); break; }
        catch (e) { if (i >= 5 || !["TX_NOT_FOUND", "TX_UNCONFIRMED"].includes((e as ApiErr).code)) throw e; await new Promise((r) => setTimeout(r, 2000)); }
      }
      setStep("done"); toast({ text: "Payment confirmed on-chain.", tone: "safe", tx: h }); onPaid();
    } catch (e) { setError((e as Error).message); }
  };
  const st = (k: string, order: string[]) => (step === k ? (error ? "error" : "active") : step && order.indexOf(step) > order.indexOf(k) ? "done" : "todo") as "todo" | "active" | "done" | "error";
  const order = ["order", "approve", "pay", "confirm", "done"];
  return (
    <div className="mt-4">
      {step && (
        <ol className="mb-4">
          <Step state={st("order", order)} title="Create order" />
          <Step state={st("approve", order)} title="Allow USDG for this payment" />
          <Step state={st("pay", order)} title="Pay through the revenue contract">{tx && <TxLink h={tx} />}</Step>
          <Step state={st("confirm", order)} title="Check the payment on-chain" />
        </ol>
      )}
      {error && <p className="mb-3 text-[13px] text-danger" role="alert">{error}</p>}
      <Button className="w-full" busy={!!step && step !== "done" && !error} onClick={buy}>{w.address ? "Buy" : "Connect wallet and buy"}</Button>
    </div>
  );
}

function Chat({ agent, auth, available }: { agent: Agent; auth: { authorization: string }; available: boolean }) {
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { api<{ messages: Msg[] }>(`/v1/market/agents/${agent.id}/chat`, { headers: auth }).then((r) => setMsgs(r.messages)).catch(() => {}); }, [agent.id, auth]);
  useEffect(() => { end.current?.scrollIntoView({ block: "nearest" }); }, [msgs, busy]);
  const send = async () => {
    const m = text.trim();
    if (!m || busy) return;
    setBusy(true); setError(null); setMsgs((x) => [...x, { role: "user", content: m }]); setText("");
    try {
      const r = await api<{ reply: string }>(`/v1/market/agents/${agent.id}/chat`, { method: "POST", headers: auth, json: { message: m } });
      setMsgs((x) => [...x, { role: "assistant", content: r.reply }]);
    } catch (e) { setError((e as Error).message); setMsgs((x) => x.slice(0, -1)); setText(m); } finally { setBusy(false); }
  };
  return (
    <Card>
      <div className="eyebrow">Chat</div>
      {!available && <p className="mt-2 text-[13px] text-warn">Assistants are not switched on for this server yet.</p>}
      <div className="mt-4 max-h-[460px] space-y-3 overflow-y-auto pr-1">
        {msgs.length === 0 && <p className="text-[14px] text-faint">Ask {agent.name} anything within its topic. It never needs your keys, notes or recovery words.</p>}
        {msgs.map((m, i) => (
          <div key={i} className={`max-w-[85%] whitespace-pre-wrap rounded-[12px] px-4 py-3 text-[14px] leading-6 ${m.role === "user" ? "ml-auto bg-accent/15" : "bg-raised"}`}>{m.content}</div>
        ))}
        {busy && <div className="w-24 rounded-[12px] bg-raised px-4 py-3"><span className="shimmer block h-3 w-full" /></div>}
        <div ref={end} />
      </div>
      {error && <p className="mt-3 text-[13px] text-danger" role="alert">{error}</p>}
      <form className="mt-4 flex gap-2" onSubmit={(e) => { e.preventDefault(); send(); }}>
        <Textarea rows={2} value={text} maxLength={4000} placeholder="Type a message" onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }} />
        <Button type="submit" busy={busy} disabled={!available || !text.trim()}>Send</Button>
      </form>
    </Card>
  );
}

function AddToSafe({ agent }: { agent: Agent }) {
  const w = useWallet();
  const toast = useToast();
  const r = useApi<{ vaults: { id: string; state: string }[] }>(w.address ? `/v1/safes/${w.address}` : null);
  const [busy, setBusy] = useState<string | null>(null);
  const add = async (vault: string) => {
    setBusy(vault);
    try { await ownerAction(w.signMessage, vault, "agent_install", "agent_install", { agent: agent.id }); toast({ text: `${agent.name} now watches this Safe.`, tone: "safe" }); }
    catch (e) { toast({ text: (e as Error).message, tone: "danger" }); } finally { setBusy(null); }
  };
  return (
    <Card>
      <div className="eyebrow">Add to a Safe</div>
      {!w.address ? <Button className="mt-4" onClick={() => w.connect()}>Connect the Safe owner wallet</Button>
        : !r.data?.vaults.length ? <p className="mt-2 text-[14px] text-muted">No Safe for this wallet. <Link className="text-accent" to="/safe/new">Create one</Link>.</p>
        : <ul className="mt-3 space-y-2">{r.data.vaults.map((v) => (
            <li key={v.id} className="flex items-center justify-between gap-3"><span className="mono">{short(v.id)}</span>
              <Button size="sm" busy={busy === v.id} onClick={() => add(v.id)}>Add, signed by owner</Button></li>))}</ul>}
      <p className="mt-3 text-[13px] text-faint">Adding an agent is an owner-signed action and every guardian channel is told. You can remove it any time from the Safe page.</p>
    </Card>
  );
}
