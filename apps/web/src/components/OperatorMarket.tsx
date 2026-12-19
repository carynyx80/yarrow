// Operator: deploy the revenue splitter from the connected wallet, register it (checked on-chain), remove agents.
import { useState } from "react";
import { encodeDeployData, type Hex } from "viem";
import { COMPANY_WALLET } from "@pkg/shared/src/params";
import { splitterArtifact } from "@pkg/shared/src/splitter-artifact";
import { Card, Eyebrow, Button, Field, Input, Badge, Addr, TxLink, useToast } from "./ui";
import { api, useApi } from "../lib/api";
import { useWallet, waitForTx } from "../lib/wallet";
import type { MarketConfig } from "../lib/market";

export function RevenueContractCard({ token }: { token: string }) {
  const w = useWallet();
  const toast = useToast();
  const cfg = useApi<MarketConfig>("/v1/market/config");
  const [busy, setBusy] = useState<"deploy" | "register" | null>(null);
  const [tx, setTx] = useState<string | null>(null);
  const [addr, setAddr] = useState("");
  const auth = { authorization: `Bearer ${token}` };

  const register = async (a: string) => {
    setBusy("register");
    try {
      await api("/v1/operator/market/splitter", { method: "POST", headers: auth, json: { address: a } });
      toast({ text: "Revenue contract verified on-chain and registered. Payments are open.", tone: "safe" }); cfg.reload();
    } catch (e) { toast({ text: (e as Error).message, tone: "danger" }); } finally { setBusy(null); }
  };
  const deploy = async () => {
    if (!token) return toast({ text: "Enter the operator token first, so the new contract can be registered.", tone: "danger" });
    setBusy("deploy");
    try {
      if (!w.address) await w.connect();
      const usdg = cfg.data?.token as Hex;
      const data = encodeDeployData({ abi: splitterArtifact.abi, bytecode: splitterArtifact.bytecode as Hex, args: [usdg, COMPANY_WALLET] });
      const h = await w.sendTx(null, data);
      setTx(h);
      const r = await waitForTx(h);
      if (!r.contractAddress) throw new Error("The deploy did not create a contract.");
      setAddr(r.contractAddress);
      await register(r.contractAddress);
    } catch (e) { toast({ text: (e as Error).message, tone: "danger" }); } finally { setBusy(null); }
  };

  const s = cfg.data?.splitter;
  return (
    <Card>
      <div className="flex items-center justify-between"><Eyebrow>Revenue contract</Eyebrow>{s ? <Badge tone="safe">Live</Badge> : <Badge tone="warn">Not deployed</Badge>}</div>
      {s ? (
        <p className="mt-3 text-[14px] text-muted">Marketplace payments go through <Addr a={s.address} />. Each pay() sends 90% to the expert and 10% to <Addr a={COMPANY_WALLET} /> in USDG, in one transaction. The contract has no owner and holds no funds.</p>
      ) : (
        <>
          <p className="mt-3 text-[14px] text-muted">
            Deploy YarrowRevenueSplitter from your connected wallet. You pay the gas; no key ever touches the server. Settings are fixed in the contract: token USDG, treasury <Addr a={COMPANY_WALLET} />, fee 10%.
            After it confirms, the server compares the on-chain code with the compiled contract (solc {splitterArtifact.compiler.split("+")[0]}) before opening payments.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button busy={busy === "deploy"} onClick={deploy}>{w.address ? "Deploy from connected wallet" : "Connect wallet and deploy"}</Button>
          </div>
          {tx && <p className="mt-3 text-[13px]">Deploy transaction: <TxLink h={tx} /></p>}
          <form className="mt-5 flex flex-col gap-2 sm:flex-row sm:items-end" onSubmit={(e) => { e.preventDefault(); register(addr.trim()); }}>
            <div className="flex-1"><Field label="Or register an already deployed address"><Input className="mono" value={addr} onChange={(e) => setAddr(e.target.value)} placeholder="0x..." /></Field></div>
            <Button type="submit" variant="ghost" busy={busy === "register"} disabled={!token || !addr}>Verify and register</Button>
          </form>
        </>
      )}
    </Card>
  );
}

export function DelistCard({ token }: { token: string }) {
  const toast = useToast();
  const [id, setId] = useState("");
  const [reason, setReason] = useState("");
  const go = async () => {
    try { await api(`/v1/operator/market/agents/${id.trim()}/delist`, { method: "POST", headers: { authorization: `Bearer ${token}` }, json: { reason } }); toast({ text: "Agent removed from the marketplace.", tone: "safe" }); setId(""); setReason(""); }
    catch (e) { toast({ text: (e as Error).message, tone: "danger" }); }
  };
  return (
    <Card>
      <Eyebrow>Remove an agent</Eyebrow>
      <p className="mt-2 text-[14px] text-muted">Publishing is open, so agents go live without review. Remove one that breaks the rules; the expert sees the reason.</p>
      <form className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-end" onSubmit={(e) => { e.preventDefault(); go(); }}>
        <div className="sm:w-56"><Field label="Agent id"><Input className="mono" value={id} onChange={(e) => setId(e.target.value)} placeholder="ag_..." /></Field></div>
        <div className="flex-1"><Field label="Reason"><Input value={reason} onChange={(e) => setReason(e.target.value)} /></Field></div>
        <Button type="submit" variant="danger" disabled={!token || !id || !reason}>Remove</Button>
      </form>
    </Card>
  );
}
