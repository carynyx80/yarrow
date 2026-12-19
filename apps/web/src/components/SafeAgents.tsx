// Marketplace automation agents watching this Safe. They can cancel requests or alert; they never move funds.
import { Link } from "react-router-dom";
import { useState } from "react";
import type { Hex } from "viem";
import { assetByAddress } from "@pkg/shared/src/tokens";
import { Card, Eyebrow, Button, useToast } from "./ui";
import { useApi } from "../lib/api";
import { fmtAsset, short } from "../lib/format";
import { ownerAction } from "../lib/safeOps";
import { describeRule, type Rule } from "../lib/market";

type Install = { id: number; agentId: string; name: string; rules: Rule[]; agentStatus: string };

export function AgentsCard({ vault, isOwner, sign, onChanged }: { vault: string; isOwner: boolean; sign: (m: string) => Promise<Hex>; onChanged: () => void }) {
  const toast = useToast();
  const r = useApi<{ installs: Install[] }>(`/v1/safe/${vault}/agents`);
  const [busy, setBusy] = useState<number | null>(null);
  const remove = async (i: Install) => {
    setBusy(i.id);
    try { await ownerAction(sign, vault, "agent_remove", "agent_remove", { install: i.id }); toast({ text: `${i.name} removed.`, tone: "safe" }); r.reload(); onChanged(); }
    catch (e) { toast({ text: (e as Error).message, tone: "danger" }); } finally { setBusy(null); }
  };
  return (
    <Card>
      <div className="flex items-center justify-between"><Eyebrow>Automation agents</Eyebrow><Link to="/market" className="text-[13px] text-accent hover:underline">Browse</Link></div>
      {!r.data?.installs.length ? <p className="mt-3 text-[14px] text-muted">No agents watch this Safe. Agents from the marketplace can cancel or flag withdrawal requests that match their rules.</p> : (
        <ul className="mt-3 space-y-3">{r.data.installs.map((i) => (
          <li key={i.id} className="rounded-[12px] border border-line p-3">
            <div className="flex items-center justify-between gap-3">
              <Link to={`/market/${i.agentId}`} className="font-semibold hover:text-accent">{i.name}</Link>
              {isOwner && <Button size="sm" variant="ghost" busy={busy === i.id} onClick={() => remove(i)}>Remove</Button>}
            </div>
            <ul className="mt-2 space-y-1 text-[13px] text-muted">{i.rules.map((ru, k) => <li key={k}>{describeRule(ru, fmtAsset, (a) => assetByAddress(a)?.symbol ?? short(a))}</li>)}</ul>
            {i.agentStatus !== "live" && <p className="mt-2 text-[12px] text-warn">This agent is {i.agentStatus} and is not running.</p>}
          </li>))}</ul>
      )}
    </Card>
  );
}
