import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { MARKET } from "@pkg/shared/src/market";
import { assets, assetByAddress } from "@pkg/shared/src/tokens";
import { PageHeader, Card, Button, Field, Input, Textarea, useToast } from "../components/ui";
import { api } from "../lib/api";
import { useWallet } from "../lib/wallet";
import { fmtUnits, parseUnits } from "../lib/format";
import { marketAuth, type Agent, type Rule } from "../lib/market";

type RuleDraft = { action: "alert" | "cancel"; asset: string; min: string; allow: string; useHours: boolean; from: string; to: string };
const blankRule = (): RuleDraft => ({ action: "alert", asset: "", min: "", allow: "", useHours: false, from: "22", to: "6" });
const seg = (on: boolean) => `h-10 flex-1 rounded-[10px] border text-[14px] font-semibold transition ${on ? "border-accent bg-accent/10 text-accent" : "border-line text-muted hover:text-ink"}`;

function toRule(d: RuleDraft): Rule {
  const r: Rule = { action: d.action };
  if (d.asset) r.assets = [d.asset];
  if (d.min.trim()) {
    const a = assetByAddress(d.asset);
    if (!a) throw new Error("Pick the asset the minimum amount is in.");
    r.minAmount = parseUnits(d.min, a.decimals).toString();
  }
  const allow = d.allow.split(/[\s,]+/).map((x) => x.trim().toLowerCase()).filter(Boolean);
  if (allow.length) r.notTo = allow;
  if (d.useHours) r.hoursUtc = [Number(d.from), Number(d.to)];
  return r;
}
function fromRule(r: Rule): RuleDraft {
  const a = r.assets?.[0] ? assetByAddress(r.assets[0]) : undefined;
  return { action: r.action, asset: r.assets?.[0] ?? "", min: r.minAmount && a ? fmtUnits(r.minAmount, a.decimals, a.decimals).replace(/,/g, "") : "", allow: (r.notTo ?? []).join("\n"),
    useHours: !!r.hoursUtc, from: String(r.hoursUtc?.[0] ?? 22), to: String(r.hoursUtc?.[1] ?? 6) };
}

export default function MarketPublish() {
  const { id } = useParams();
  const nav = useNavigate();
  const w = useWallet();
  const toast = useToast();
  const [kind, setKind] = useState<"automation" | "assistant">("automation");
  const [name, setName] = useState("");
  const [tagline, setTagline] = useState("");
  const [description, setDescription] = useState("");
  const [price, setPrice] = useState("0");
  const [billing, setBilling] = useState<"once" | "monthly">("once");
  const [instructions, setInstructions] = useState("");
  const [rules, setRules] = useState<RuleDraft[]>([blankRule()]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id || !w.address) return;
    marketAuth(w.address, w.signMessage).then((a) => api<Agent>(`/v1/market/agents/${id}`, { headers: a })).then((a) => {
      setKind(a.kind); setName(a.name); setTagline(a.tagline); setDescription(a.description); setPrice(fmtUnits(a.price, 6, 6).replace(/,/g, "")); setBilling(a.billing);
      if (a.config?.instructions) setInstructions(a.config.instructions);
      if (a.config?.rules) setRules(a.config.rules.map(fromRule));
    }).catch((e) => setError(e.message));
  }, [id, w.address]); // eslint-disable-line react-hooks/exhaustive-deps

  const submit = async () => {
    setError(null); setBusy(true);
    try {
      const addr = w.address ?? (await w.connect());
      const a = await marketAuth(addr, w.signMessage);
      const body = { kind, name, tagline, description, price: parseUnits(price || "0", 6).toString(), billing,
        config: kind === "automation" ? { rules: rules.map(toRule) } : { instructions } };
      const r = await api<Agent>(id ? `/v1/market/agents/${id}` : "/v1/market/agents", { method: id ? "PUT" : "POST", headers: a, json: body });
      toast({ text: id ? "Saved." : "Published. It is live now.", tone: "safe" });
      nav(`/market/${r.id}`);
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  const setRule = (i: number, p: Partial<RuleDraft>) => setRules((rs) => rs.map((r, j) => (j === i ? { ...r, ...p } : r)));
  const pool = assets.filter((a) => a.kind !== "native");

  return (
    <div className="mx-auto max-w-[760px] space-y-6">
      <PageHeader eyebrow="Marketplace" title={id ? "Edit agent" : "Publish an agent"}>
        Your agent goes live the moment you publish. You set the price; buyers pay on-chain and the revenue contract sends you 90% in the same transaction.
      </PageHeader>
      <Card className="space-y-5">
        {!id && (
          <Field label="Type">
            <div className="flex gap-2">
              <button type="button" className={seg(kind === "automation")} onClick={() => setKind("automation")}>Safe automation</button>
              <button type="button" className={seg(kind === "assistant")} onClick={() => setKind("assistant")}>AI assistant</button>
            </div>
          </Field>
        )}
        <Field label="Name"><Input value={name} maxLength={MARKET.nameMax} onChange={(e) => setName(e.target.value)} placeholder={kind === "automation" ? "Allowlist guard" : "Safe settings coach"} /></Field>
        <Field label="Tagline"><Input value={tagline} maxLength={MARKET.taglineMax} onChange={(e) => setTagline(e.target.value)} /></Field>
        <Field label="Description"><Textarea rows={4} value={description} maxLength={MARKET.descriptionMax} onChange={(e) => setDescription(e.target.value)} /></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Price in USDG" hint="0 makes it free. Up to 10,000."><Input inputMode="decimal" className="mono" value={price} onChange={(e) => setPrice(e.target.value)} /></Field>
          <Field label="Billing">
            <div className="flex gap-2">
              <button type="button" className={seg(billing === "once")} onClick={() => setBilling("once")}>One time</button>
              <button type="button" className={seg(billing === "monthly")} onClick={() => setBilling("monthly")}>Monthly</button>
            </div>
          </Field>
        </div>
      </Card>

      {kind === "assistant" ? (
        <Card>
          <Field label="Instructions for the assistant" hint="Private to you. Buyers see the description, not these instructions. Platform rules always apply: it never asks for keys or promises returns.">
            <Textarea rows={10} value={instructions} maxLength={MARKET.instructionsMax} onChange={(e) => setInstructions(e.target.value)} placeholder="You help people choose Safe delays and spending limits..." />
          </Field>
        </Card>
      ) : (
        <div className="space-y-3">
          {rules.map((r, i) => (
            <Card key={i} className="space-y-4">
              <div className="flex items-center justify-between"><div className="eyebrow">Rule {i + 1}</div>
                {rules.length > 1 && <Button size="sm" variant="ghost" onClick={() => setRules((rs) => rs.filter((_, j) => j !== i))}>Remove</Button>}</div>
              <Field label="When it matches">
                <div className="flex gap-2">
                  <button type="button" className={seg(r.action === "alert")} onClick={() => setRule(i, { action: "alert" })}>Alert the owner</button>
                  <button type="button" className={seg(r.action === "cancel")} onClick={() => setRule(i, { action: "cancel" })}>Cancel the request</button>
                </div>
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Asset (optional)">
                  <select className="h-11 w-full rounded-[10px] border border-line bg-raised px-3" value={r.asset} onChange={(e) => setRule(i, { asset: e.target.value })}>
                    <option value="">Any asset</option>{pool.map((a) => <option key={a.address} value={a.address.toLowerCase()}>{a.symbol}</option>)}
                  </select>
                </Field>
                <Field label="Minimum amount (optional)" hint="Needs an asset."><Input className="mono" inputMode="decimal" value={r.min} onChange={(e) => setRule(i, { min: e.target.value })} /></Field>
              </div>
              <Field label="Approved destinations (optional)" hint="Matches when the destination is NOT on this list. One address per line.">
                <Textarea rows={3} className="mono" value={r.allow} onChange={(e) => setRule(i, { allow: e.target.value })} />
              </Field>
              <label className="flex items-center gap-3 text-[14px]"><input type="checkbox" checked={r.useHours} onChange={(e) => setRule(i, { useHours: e.target.checked })} /> Only between these UTC hours</label>
              {r.useHours && (
                <div className="flex items-center gap-3"><Input className="mono w-24" type="number" min={0} max={23} value={r.from} onChange={(e) => setRule(i, { from: e.target.value })} /><span className="text-muted">to</span>
                  <Input className="mono w-24" type="number" min={0} max={23} value={r.to} onChange={(e) => setRule(i, { to: e.target.value })} /></div>
              )}
            </Card>
          ))}
          {rules.length < MARKET.rulesMax && <Button variant="ghost" onClick={() => setRules((rs) => [...rs, blankRule()])}>Add a rule</Button>}
        </div>
      )}

      {error && <p className="text-[14px] text-danger" role="alert">{error}</p>}
      <div className="flex justify-end"><Button size="lg" busy={busy} onClick={submit}>{id ? "Save changes" : w.address ? "Sign and publish" : "Connect wallet and publish"}</Button></div>
    </div>
  );
}
