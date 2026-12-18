import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { assets, assetByAddress, NATIVE } from "@pkg/shared/src/tokens";
import { PageHeader, Card, Eyebrow, Button, Badge, Addr, TxLink, Drawer, Field, Input, LoadingRows, ErrorState, Meter, Empty, useToast, HashBlock, inputCls } from "../components/ui";
import { CountdownRing } from "../components/CountdownRing";
import { useApi, api } from "../lib/api";
import { useWallet, waitForTx, balanceOf } from "../lib/wallet";
import { usePrices, valueOf } from "../lib/hooks";
import { fmtUnits, parseUnits, usd, humanDelay, localTime, short } from "../lib/format";
import { ownerAction } from "../lib/safeOps";
import { play } from "../lib/audio";

export type VaultView = {
  vault: string; owner: string; state: "normal" | "frozen"; delay: number; executionWindow: number;
  recovery: { root: string; epoch: number; usedLeaves: number[]; leaves: number };
  actionNonce: number; ownerNonce: number; pendingDelay: { delay: number; effectiveAt: number } | null; pendingOwner: { owner: string; effectiveAt: number } | null;
  sweepRecipient: string | null; assets: string[]; balances: { asset: string; amount: string }[];
  requests: { request_id: number; asset: string; amount: string; to_address: string; requested_at: number; unlock_at: number; expires_at: number; status: string }[];
  alertSubscriptions: number;
};
const DELAYS = [3600, 6 * 3600, 24 * 3600, 3 * 86400, 7 * 86400];

export default function SafeDetail() {
  const { vault = "" } = useParams();
  const w = useWallet();
  const toast = useToast();
  const v = useApi<VaultView>(`/v1/safe/${vault}`, 10_000);
  const ev = useApi<{ events: { id: number; kind: string; data: any; created_at: string }[] }>(`/v1/safe/${vault}/events`, 15_000);
  const { bySymbol } = usePrices();
  const [drawer, setDrawer] = useState<null | "deposit" | "request" | "delay" | "owner" | "alerts">(null);
  const [busy, setBusy] = useState<string | null>(null);

  if (v.loading) return <LoadingRows n={5} />;
  if (v.error || !v.data) return <ErrorState error={v.error} retry={v.reload} />;
  const d = v.data;
  const isOwner = w.address?.toLowerCase() === d.owner;
  const now = Date.now() / 1000;
  const rows = d.balances.map((b) => ({ ...b, ...valueOf(b.asset, b.amount, bySymbol) }));
  const total = rows.reduce((s, r) => s + (r.usd ?? 0), 0);
  const pending = d.requests.filter((r) => r.status === "pending");

  const act = async (label: string, kind: string, action: string, fields: Record<string, unknown>) => {
    setBusy(label);
    try { await ownerAction(w.signMessage, vault, kind, action, fields); toast({ text: `${label}: done.`, tone: "safe" }); play(kind === "request" ? "requested" : "step"); v.reload(); ev.reload(); setDrawer(null); }
    catch (e) { toast({ text: (e as Error).message, tone: "danger" }); play("error"); }
    finally { setBusy(null); }
  };

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Safe" title={<span className="mono !font-mono text-[28px] sm:text-[34px]">{short(d.vault)}</span>}
        actions={<>
          <Link to={`/safe/${vault}/emergency`}><Button variant="danger">Freeze &amp; Sweep</Button></Link>
          <Link to={`/safe/${vault}/recovery`}><Button variant="ghost">Recovery</Button></Link>
        </>} />

      {d.state === "frozen" && <div className="rounded-[14px] border border-danger/50 bg-danger/5 p-4 text-danger" role="alert">This Safe is frozen after an emergency sweep to <Addr a={d.sweepRecipient} />. Owner withdrawals stay disabled until the recovery key is rotated and the Safe is unfrozen.</div>}
      {!isOwner && w.address && <div className="rounded-[14px] border border-line p-4 text-muted">You are viewing this Safe read-only. The owner is <Addr a={d.owner} />.</div>}

      <div className="grid gap-4 lg:grid-cols-12">
        <Card className="lg:col-span-8">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div><Eyebrow>Locked value</Eyebrow><div className="num-hero mt-2">{usd(total)}</div><div className="mono-s mt-1 text-faint">Priced by on-chain feeds; display only.</div></div>
            {isOwner && <div className="flex flex-wrap gap-2"><Button onClick={() => setDrawer("deposit")} disabled={!isOwner}>Deposit</Button><Button variant="ghost" onClick={() => setDrawer("request")} disabled={d.state === "frozen"}>Request withdrawal</Button></div>}
            {!isOwner && <Button onClick={() => setDrawer("deposit")} disabled={!w.address}>Deposit</Button>}
          </div>
          {rows.length === 0 ? <div className="mt-6"><Empty title="Nothing in this Safe yet." action={<Button size="sm" onClick={() => setDrawer("deposit")} disabled={!w.address}>Deposit</Button>}>Deposit USDG, ETH, WETH, cbBTC or a stock token.</Empty></div> : (
            <div className="mt-6 overflow-x-auto"><table className="w-full min-w-[560px]">
              <thead><tr className="label text-left text-faint"><th className="py-2 font-medium">Asset</th><th className="py-2 text-right font-medium">Amount</th><th className="py-2 text-right font-medium">Value</th><th className="w-32 py-2 pl-4 font-medium">Share</th></tr></thead>
              <tbody>{rows.map((r) => (
                <tr key={r.asset} className="border-t border-line">
                  <td className="py-3"><div className="font-semibold">{r.symbol}</div><div className="mono-s text-faint">{assetByAddress(r.asset)?.name}</div></td>
                  <td className="mono py-3 text-right">{r.qty.toLocaleString(undefined, { maximumFractionDigits: 6 })}</td>
                  <td className="mono py-3 text-right" title={r.price?.updatedAt ? `Price updated ${localTime(r.price.updatedAt)}` : "No price feed on Robinhood Chain yet"}>
                    {r.usd == null ? "—" : usd(r.usd)} {r.price?.stale && <Badge tone="warn">stale</Badge>}
                  </td>
                  <td className="py-3 pl-4"><Meter value={r.usd ?? 0} max={total || 1} /></td>
                </tr>))}</tbody>
            </table></div>
          )}
        </Card>
        <Card className="lg:col-span-4">
          <Eyebrow>Status</Eyebrow>
          <dl className="mt-4 space-y-3">
            <div className="flex justify-between"><dt className="text-muted">State</dt><dd><Badge tone={d.state === "frozen" ? "danger" : "safe"}>{d.state}</Badge></dd></div>
            <div className="flex justify-between"><dt className="text-muted">Delay</dt><dd className="mono">{humanDelay(d.delay)}</dd></div>
            <div className="flex justify-between"><dt className="text-muted">Recovery epoch</dt><dd className="mono">{d.recovery.epoch}</dd></div>
            <div><div className="flex justify-between"><dt className="text-muted">Recovery keys used</dt><dd className="mono">{d.recovery.usedLeaves.length} / {d.recovery.leaves}</dd></div><div className="mt-2"><Meter value={d.recovery.usedLeaves.length} max={d.recovery.leaves} /></div></div>
            <div className="flex justify-between gap-2"><dt className="text-muted">Owner</dt><dd><Addr a={d.owner} /></dd></div>
            <div><dt className="text-muted">Recovery root</dt><dd className="mt-1"><HashBlock h={d.recovery.root} /></dd></div>
            <div className="flex justify-between"><dt className="text-muted">Alert webhooks</dt><dd className="mono">{d.alertSubscriptions}</dd></div>
          </dl>
          {isOwner && <div className="mt-5 flex flex-wrap gap-2"><Button size="sm" variant="ghost" onClick={() => setDrawer("delay")}>Change delay</Button><Button size="sm" variant="ghost" onClick={() => setDrawer("alerts")}>Alerts</Button><Button size="sm" variant="ghost" onClick={() => setDrawer("owner")}>Change owner</Button></div>}
        </Card>
      </div>

      {(d.pendingDelay || d.pendingOwner) && (
        <Card className="border-warn/50">
          <Eyebrow>Pending changes</Eyebrow>
          {d.pendingDelay && <div className="mt-3 flex flex-wrap items-center justify-between gap-3"><span>Delay → <span className="mono">{humanDelay(d.pendingDelay.delay)}</span> from {localTime(d.pendingDelay.effectiveAt)}</span>
            {isOwner && <span className="flex gap-2"><Button size="sm" variant="ghost" busy={busy === "Cancel delay"} onClick={() => act("Cancel delay", "cancel_delay", "cancel_delay", {})}>Cancel</Button><Button size="sm" disabled={now < d.pendingDelay.effectiveAt} busy={busy === "Apply delay"} onClick={() => act("Apply delay", "apply_delay", "apply_delay", {})}>Apply</Button></span>}</div>}
          {d.pendingOwner && <div className="mt-3 flex flex-wrap items-center justify-between gap-3"><span>Owner → <Addr a={d.pendingOwner.owner} /> from {localTime(d.pendingOwner.effectiveAt)}</span>
            {isOwner && <Button size="sm" disabled={now < d.pendingOwner.effectiveAt} busy={busy === "Change owner"} onClick={() => act("Change owner", "execute_owner", "execute_owner", {})}>Execute</Button>}</div>}
          <p className="mt-3 text-[13px] text-faint">If you did not make this change, sweep now.</p>
        </Card>
      )}

      <section>
        <h2 className="display-m mb-4">Withdrawals</h2>
        {d.requests.length === 0 ? <Empty title="No withdrawal requests." /> : (
          <div className="grid gap-4 md:grid-cols-2">
            {d.requests.map((r) => {
              const a = assetByAddress(r.asset);
              const unlocked = now >= r.unlock_at;
              return (
                <Card key={r.request_id} className={r.status === "pending" ? "" : "opacity-70"}>
                  <div className="flex gap-5">
                    {r.status === "pending" ? <CountdownRing start={r.requested_at} end={r.unlock_at} label={unlocked ? "executable" : "until unlock"} /> : <div className="flex h-[132px] w-[132px] items-center justify-center"><Badge tone={r.status === "executed" ? "safe" : "neutral"}>{r.status}</Badge></div>}
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="mono text-[16px]">{fmtUnits(r.amount, a?.decimals ?? 18)} {a?.symbol}</div>
                      <div className="text-[13px] text-muted">to <Addr a={r.to_address} /></div>
                      <div className="mono-s text-faint">#{r.request_id} · unlocks {localTime(r.unlock_at)}</div>
                      <div className="mono-s text-faint">expires {localTime(r.expires_at)}</div>
                      {r.status === "pending" && (
                        <div className="flex flex-wrap gap-2 pt-2">
                          {isOwner && <Button size="sm" variant="ghost" busy={busy === `Cancel #${r.request_id}`} onClick={() => act(`Cancel #${r.request_id}`, "cancel", "cancel_withdrawal", { requestId: r.request_id })}>Cancel</Button>}
                          {isOwner && unlocked && d.state === "normal" && <Button size="sm" busy={busy === `Execute #${r.request_id}`} onClick={() => act(`Execute #${r.request_id}`, "execute", "execute_withdrawal", { requestId: r.request_id })}>Execute</Button>}
                          <Link to={`/safe/${vault}/emergency`}><Button size="sm" variant="danger">Not me: sweep</Button></Link>
                        </div>
                      )}
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>
        )}
        {pending.length > 0 && <p className="mt-3 text-[13px] text-faint">Executed withdrawals are paid from the company wallet; see Proof for payout status.</p>}
      </section>

      <section>
        <h2 className="display-m mb-4">History</h2>
        {ev.loading ? <LoadingRows /> : !ev.data?.events.length ? <Empty title="No events yet." /> : (
          <ol className="space-y-2">{ev.data.events.map((e) => (
            <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-line px-4 py-3">
              <span className="font-semibold">{e.kind.replace(/([a-z])([A-Z])/g, "$1 $2")}</span>
              <span className="flex flex-wrap items-center gap-3 text-[13px] text-muted">
                {e.data?.amount && e.data?.asset && <span className="mono">{fmtUnits(e.data.amount, assetByAddress(e.data.asset)?.decimals ?? 18)} {assetByAddress(e.data.asset)?.symbol}</span>}
                {e.data?.txHash && <TxLink h={e.data.txHash} />}
                <span className="mono-s text-faint">{new Date(e.created_at).toLocaleString()}</span>
              </span>
            </li>))}</ol>
        )}
      </section>

      <DepositDrawer open={drawer === "deposit"} onClose={() => setDrawer(null)} vault={vault} onDone={() => { v.reload(); ev.reload(); }} />
      <RequestDrawer open={drawer === "request"} onClose={() => setDrawer(null)} d={d} busy={busy === "Request"} onSubmit={(asset, amount, to) => act("Request", "request", "request_withdrawal", { asset, amount, to })} />
      <Drawer open={drawer === "delay"} onClose={() => setDrawer(null)} title="Change delay">
        <p className="text-muted">Current: <span className="mono">{humanDelay(d.delay)}</span>. Longer takes effect now. Shorter waits {humanDelay(Math.max(48 * 3600, d.delay))} so a thief cannot rush it.</p>
        <div className="mt-4 flex flex-wrap gap-2">{DELAYS.filter((x) => x !== d.delay).map((x) => (
          <Button key={x} variant="ghost" busy={busy === `Delay ${x}`} onClick={() => x > d.delay ? act(`Delay ${x}`, "increase_delay", "increase_delay", { delay: x }) : act(`Delay ${x}`, "propose_delay", "propose_delay", { delay: x })}>{humanDelay(x)} {x < d.delay ? "(proposal)" : ""}</Button>))}</div>
      </Drawer>
      <OwnerDrawer open={drawer === "owner"} onClose={() => setDrawer(null)} busy={busy === "Propose owner"} delay={d.delay} onSubmit={(o) => act("Propose owner", "propose_owner", "propose_owner", { newOwner: o.toLowerCase() })} />
      <AlertsDrawer open={drawer === "alerts"} onClose={() => setDrawer(null)} vault={vault} onDone={() => v.reload()} />
    </div>
  );
}

function DepositDrawer({ open, onClose, vault, onDone }: { open: boolean; onClose: () => void; vault: string; onDone: () => void }) {
  const w = useWallet(); const toast = useToast();
  const [asset, setAsset] = useState(assets[1].address as string);
  const [amt, setAmt] = useState("");
  const [busy, setBusy] = useState(false), [status, setStatus] = useState(""), [err, setErr] = useState<string | null>(null);
  const [bal, setBal] = useState<bigint | null>(null);
  const a = assetByAddress(asset)!;
  const refresh = async (x: string) => { if (w.address) setBal(await balanceOf(x, w.address).catch(() => null)); };
  const go = async () => {
    setErr(null); setBusy(true);
    try {
      const raw = parseUnits(amt, a.decimals);
      if (raw <= 0n) throw new Error("Enter an amount.");
      setStatus("Confirm the transfer in your wallet…");
      const h = await w.sendTagged(a.address, raw, "vault", vault);
      setStatus("Waiting for confirmation…");
      await waitForTx(h);
      setStatus("Crediting your Safe…");
      await api("/v1/safe/deposit", { method: "POST", json: { vault, asset: a.address, amount: raw.toString(), txHash: h } });
      toast({ text: `Deposited ${amt} ${a.symbol}.`, tone: "safe", tx: h }); play("lock"); onDone(); onClose(); setAmt("");
    } catch (e) { setErr((e as Error).message); play("error"); } finally { setBusy(false); setStatus(""); }
  };
  return (
    <Drawer open={open} onClose={onClose} title="Deposit">
      <div className="space-y-4">
        <Field label="Asset"><select className={inputCls} value={asset} onChange={(e) => { setAsset(e.target.value); refresh(e.target.value); }} onFocus={() => refresh(asset)}>
          {assets.map((x) => <option key={x.address} value={x.address}>{x.symbol} · {x.name}</option>)}</select></Field>
        <Field label="Amount" hint={bal !== null ? <>Wallet balance: <span className="mono">{fmtUnits(bal, a.decimals)}</span></> : undefined}><Input inputMode="decimal" className="mono" value={amt} onChange={(e) => setAmt(e.target.value)} placeholder="0.00" /></Field>
        <p className="text-[13px] text-faint">Your wallet sends a {a.address === NATIVE ? "plain ETH payment" : `${a.symbol} transfer`} to the company wallet with this Safe's address tagged in the transaction data. Use a regular wallet, not a smart-contract wallet. Stock tokens may be paused by their issuer.</p>
        {status && <p className="text-muted" aria-live="polite">{status}</p>}
        {err && <p className="text-danger" role="alert">{err}</p>}
        <Button onClick={go} busy={busy} disabled={!w.address || !amt}>Deposit</Button>
      </div>
    </Drawer>
  );
}

function RequestDrawer({ open, onClose, d, onSubmit, busy }: { open: boolean; onClose: () => void; d: VaultView; busy: boolean; onSubmit: (asset: string, amount: string, to: string) => void }) {
  const w = useWallet();
  const [asset, setAsset] = useState(d.balances[0]?.asset ?? "");
  const [amt, setAmt] = useState(""), [to, setTo] = useState(w.address ?? ""), [err, setErr] = useState<string | null>(null);
  const a = assetByAddress(asset);
  return (
    <Drawer open={open} onClose={onClose} title="Request withdrawal">
      {!d.balances.length ? <p className="text-muted">Nothing to withdraw.</p> : (
        <div className="space-y-4">
          <Field label="Asset"><select className={inputCls} value={asset} onChange={(e) => setAsset(e.target.value)}>{d.balances.map((b) => <option key={b.asset} value={b.asset}>{assetByAddress(b.asset)?.symbol} · {fmtUnits(b.amount, assetByAddress(b.asset)?.decimals ?? 18)}</option>)}</select></Field>
          <Field label="Amount"><Input inputMode="decimal" className="mono" value={amt} onChange={(e) => setAmt(e.target.value)} /></Field>
          <Field label="Send to"><Input className="mono" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
          <p className="text-[13px] text-faint">Executable after {humanDelay(d.delay)}, for 72 hours. Your alert webhooks fire now.</p>
          {err && <p className="text-danger">{err}</p>}
          <Button busy={busy} onClick={() => { try { setErr(null); if (!/^0x[0-9a-fA-F]{40}$/.test(to)) throw new Error("Destination is not an address."); onSubmit(asset, parseUnits(amt, a?.decimals ?? 18).toString(), to); } catch (e) { setErr((e as Error).message); } }}>Sign request</Button>
        </div>
      )}
    </Drawer>
  );
}

function OwnerDrawer({ open, onClose, onSubmit, busy, delay }: { open: boolean; onClose: () => void; onSubmit: (o: string) => void; busy: boolean; delay: number }) {
  const [o, setO] = useState("");
  return (
    <Drawer open={open} onClose={onClose} title="Change owner">
      <p className="text-muted">The new owner takes over after {humanDelay(delay)}. Your recovery key can still sweep during that time.</p>
      <div className="mt-4 space-y-4"><Field label="New owner address"><Input className="mono" value={o} onChange={(e) => setO(e.target.value)} /></Field>
        <Button busy={busy} disabled={!/^0x[0-9a-fA-F]{40}$/.test(o)} onClick={() => onSubmit(o)}>Propose</Button></div>
    </Drawer>
  );
}

function AlertsDrawer({ open, onClose, vault, onDone }: { open: boolean; onClose: () => void; vault: string; onDone: () => void }) {
  const [url, setUrl] = useState(""), [secret, setSecret] = useState<string | null>(null), [err, setErr] = useState<string | null>(null), [busy, setBusy] = useState(false);
  return (
    <Drawer open={open} onClose={onClose} title="Alerts">
      <div className="space-y-4">
        <p className="text-muted">Get a signed HTTPS POST the moment a withdrawal, delay change, owner change or sweep happens, plus reminders at 50% and 90% of the delay. Point it at a chat bot, a phone automation, or your own server.</p>
        <p className="text-[13px] text-faint">Email and push alerts need provider keys and are not switched on yet.</p>
        <Field label="Webhook URL (https)"><Input className="mono" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://" /></Field>
        {err && <p className="text-danger">{err}</p>}
        {secret ? (
          <div className="rounded-[10px] border border-safe/40 p-3"><div className="label text-safe">Subscribed. Signing secret (shown once):</div><div className="mono mt-1 break-all">{secret}</div><p className="mt-2 text-[13px] text-faint">Verify the <span className="mono">x-signature-sha256</span> header as HMAC-SHA256 of the body.</p></div>
        ) : <Button busy={busy} onClick={async () => { setErr(null); setBusy(true); try { const r = await api<{ secret: string }>(`/v1/alerts/${vault}`, { method: "PUT", json: { webhookUrl: url } }); setSecret(r.secret); onDone(); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); } }}>Subscribe</Button>}
      </div>
    </Drawer>
  );
}
