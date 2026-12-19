// Receiver side of payment links: create, share (URL + QR), list and revoke. Authorised by a key derived from the local stealth keys.
import { useCallback, useEffect, useMemo, useState } from "react";
import QRCode from "qrcode";
import { privateKeyToAccount } from "viem/accounts";
import { brand } from "@pkg/shared/src/brand";
import { denominations, denomById } from "@pkg/shared/src/tokens";
import { PAYLINK, payLinkMessage, payLinkManageKey, type PayLinkAction } from "@pkg/shared/src/cash_v2";
import { Card, Eyebrow, Button, Field, Input, Badge, Copy, Empty, useToast } from "./ui";
import { api } from "../lib/api";
import * as local from "../lib/vault";
import { localTime } from "../lib/format";

type Link = { id: string; status: "active" | "paid" | "revoked" | "expired"; label: string | null; denomId: number | null; oneTime: boolean; expiresAt: string | null; createdAt: string; payCount: number; lastPaidAt: string | null };
const EXPIRY = [{ h: 0, l: "Never" }, { h: 24, l: "1 day" }, { h: 24 * 7, l: "7 days" }, { h: 24 * 30, l: "30 days" }];
const selCls = "h-11 w-full rounded-[10px] border border-line bg-raised px-3 outline-none focus:border-accent";
export const linkUrl = (id: string) => `${location.origin}/pay/${id}`;
const tone = (s: Link["status"]) => (s === "active" ? "safe" : s === "paid" ? "accent" : "neutral");

export function PaymentLinks({ meta }: { meta: string }) {
  const toast = useToast();
  const acct = useMemo(() => { const k = local.stealthKeys(); return privateKeyToAccount(payLinkManageKey(k.spend, k.view)); }, []);
  const owner = acct.address.toLowerCase();
  const sign = useCallback(async (a: PayLinkAction) => { const issuedAt = Math.floor(Date.now() / 1000); return { issuedAt, signature: await acct.signMessage({ message: payLinkMessage(a, issuedAt, brand.name) }) }; }, [acct]);

  const [label, setLabel] = useState(""), [denom, setDenom] = useState(0), [oneTime, setOneTime] = useState(false), [hours, setHours] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const [made, setMade] = useState<{ id: string; qr: string } | null>(null);
  const [links, setLinks] = useState<Link[] | null>(null);

  const load = useCallback(async () => {
    try { const r = await api<{ links: Link[] }>("/v1/paylinks/list", { method: "POST", json: { owner, ...(await sign({ action: "list", owner })) } }); setLinks(r.links); }
    catch (e) { toast({ text: (e as Error).message, tone: "danger" }); }
  }, [owner, sign, toast]);
  useEffect(() => { load(); }, [load]);

  const create = async () => {
    setBusy("create");
    try {
      const l = label.trim(), nonce = Array.from(crypto.getRandomValues(new Uint8Array(16)), (x) => x.toString(16).padStart(2, "0")).join("");
      const ot = oneTime && denom > 0;
      const r = await api<{ id: string }>("/v1/paylinks", { method: "POST", json: { owner, meta, label: l, denomId: denom || null, expiresInHours: hours, oneTime: ot, nonce,
        ...(await sign({ action: "create", owner, meta, label: l, denom, expiresInHours: hours, oneTime: ot, nonce })) } });
      setMade({ id: r.id, qr: await QRCode.toDataURL(linkUrl(r.id), { margin: 1, width: 280 }) });
      setLabel(""); await load();
    } catch (e) { toast({ text: (e as Error).message, tone: "danger" }); } finally { setBusy(null); }
  };

  const revoke = async (id: string) => {
    setBusy(id);
    try { await api(`/v1/paylinks/${id}/revoke`, { method: "POST", json: { owner, ...(await sign({ action: "revoke", owner, id })) } }); if (made?.id === id) setMade(null); await load(); }
    catch (e) { toast({ text: (e as Error).message, tone: "danger" }); } finally { setBusy(null); }
  };

  return (
    <Card>
      <Eyebrow>Payment links</Eyebrow>
      <p className="mt-2 text-[13px] text-faint">A link carries your public meta-address, an optional label and amount. It holds no secrets. Payments arrive at one-time addresses you find with the scan above.</p>
      <div className="mt-4 grid gap-4 md:grid-cols-[1fr_auto]">
        <div className="space-y-3">
          <Field label="Label (optional)"><Input value={label} maxLength={PAYLINK.labelMax} onChange={(e) => setLabel(e.target.value.replace(/[\r\n]/g, ""))} placeholder="Rent — March" /></Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Amount">
              <select className={selCls} value={denom} onChange={(e) => { const v = Number(e.target.value); setDenom(v); if (!v) setOneTime(false); }}>
                <option value={0}>Payer chooses</option>
                {denominations.map((d) => <option key={d.id} value={d.id}>{d.label} {d.symbol}</option>)}
              </select>
            </Field>
            <Field label="Expires">
              <select className={selCls} value={hours} onChange={(e) => setHours(Number(e.target.value))}>{EXPIRY.map((x) => <option key={x.h} value={x.h}>{x.l}</option>)}</select>
            </Field>
          </div>
          <label className={`flex items-center gap-3 ${denom ? "" : "opacity-50"}`}><input type="checkbox" disabled={!denom} className="h-5 w-5 accent-[var(--accent)]" checked={oneTime && !!denom} onChange={(e) => setOneTime(e.target.checked)} /> One payment only {!denom && <span className="text-[13px] text-faint">(needs an amount)</span>}</label>
          <Button busy={busy === "create"} onClick={create}>Create link</Button>
        </div>
        {made && (
          <div className="flex flex-col items-center gap-3 md:w-[220px]">
            <img src={made.qr} alt={`QR code for payment link ${linkUrl(made.id)}`} className="w-full max-w-[220px] rounded-md bg-white p-2" />
            <p className="mono-s break-all text-center">{linkUrl(made.id)}</p>
            <Copy text={linkUrl(made.id)} label="Copy link" />
          </div>
        )}
      </div>
      <div className="mt-6">
        <div className="label mb-2">Your links</div>
        {links === null ? <p className="text-[13px] text-faint">Loading…</p> : !links.length ? <Empty title="No links yet." /> : (
          <ul className="space-y-2">{links.map((l) => { const d = l.denomId ? denomById(l.denomId) : null; return (
            <li key={l.id} className={`flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-line px-4 py-3 ${l.status === "active" ? "" : "opacity-60"}`}>
              <div className="min-w-0">
                <div className="truncate">{l.label || <span className="text-faint">No label</span>} <span className="mono text-muted">· {d ? `${d.label} ${d.symbol}` : "any amount"}</span></div>
                <div className="mono-s text-faint">/pay/{l.id}{l.oneTime ? " · one-time" : ""}{l.payCount ? ` · paid ${l.payCount}×` : ""}{l.expiresAt && l.status === "active" ? ` · expires ${localTime(Date.parse(l.expiresAt) / 1000)}` : ""}</div>
              </div>
              <span className="flex items-center gap-2">
                <Badge tone={tone(l.status)}>{l.status}</Badge>
                {l.status === "active" && <><Copy text={linkUrl(l.id)} label="Copy link" /><Button size="sm" variant="ghost" busy={busy === l.id} onClick={() => revoke(l.id)}>Revoke</Button></>}
              </span>
            </li>); })}</ul>
        )}
      </div>
    </Card>
  );
}
