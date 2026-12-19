// Shared withdrawal logic for Private Send, scheduled payouts and payment links: rebuild the tree, prove locally, relay.
import { useEffect, useState } from "react";
import { secp256k1 } from "@noble/curves/secp256k1";
import { COMPANY_WALLET } from "@pkg/shared/src/params";
import { denomById } from "@pkg/shared/src/tokens";
import { generateStealth } from "@pkg/notes/src/stealth";
import { withdrawInput } from "@pkg/notes/src/witness";
import { toHex32 } from "@pkg/notes/src/field";
import { Card, Step, Addr, TxLink } from "./ui";
import { api } from "../lib/api";
import * as local from "../lib/vault";
import { buildTree, type DenomStat } from "../lib/cash";
import { prove } from "../lib/workers";
import { play } from "../lib/audio";
import { localTime } from "../lib/format";

export type Stage = "witness" | "proving" | "relay" | "confirm" | "done" | "error";
export type Job = { commitment: string; denomId: number; stage: Stage; ms?: number; recipient?: string; txHash?: string | null; error?: string; t0?: number; stealth?: boolean; notBefore?: string | null };
export type WithdrawResult = { recipient: string; payoutId: number | null; creditId: number | null; notBefore: string | null; txHash: string | null };

const hex = (b: Uint8Array) => "0x" + Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
const setStatus = (commitment: string, f: (n: local.StoredNote) => void) => local.mutate((x) => { const n = x.notes.find((y) => y.commitment === commitment); if (n) f(n); });

/**
 * Withdraw one stored note. `to` is a 0x address (direct payout, optionally delayed) or a stealth meta-address.
 * With `payLinkId`, the ephemeral key of this one payment is sent so the server can check the address belongs to the link.
 */
export async function withdrawNote(sn: local.StoredNote, opts: { to: string; delaySeconds?: number; payLinkId?: string; onStage?: (p: Partial<Job>) => void }): Promise<WithdrawResult> {
  const upd = opts.onStage ?? (() => {});
  try {
    const note = local.parse(sn.note);
    const fresh = await api<DenomStat[]>("/v1/pool/denominations");
    const stat = fresh.find((x) => x.denomId === sn.denomId)!;
    const tree = await buildTree(sn.denomId, stat.lastRoot);
    const path = tree.path(note.leafIndex);
    if (toHex32(tree.layers[0][note.leafIndex]) !== sn.commitment) throw new Error("This note's commitment is not at its recorded position in the tree.");
    play("step");
    let recipient = opts.to.toLowerCase(), stealth: { ephemeralPubKey: string; viewTag: number } | undefined, payLink: { id: string; ephemeralPrivateKey: string } | undefined;
    if (opts.to.startsWith("st:")) {
      const eph = secp256k1.utils.randomPrivateKey();
      const g = generateStealth(opts.to, eph);
      recipient = g.stealthAddress; stealth = { ephemeralPubKey: g.ephemeralPubKey, viewTag: g.viewTag };
      if (opts.payLinkId) payLink = { id: opts.payLinkId, ephemeralPrivateKey: hex(eph) };
    }
    const fee = BigInt(stat.minimumFee);
    upd({ stage: "proving", recipient, stealth: !!stealth, t0: performance.now() });
    await setStatus(sn.commitment, (n) => { n.status = "proving"; });
    const { proof, ms } = await prove(withdrawInput(note, path, recipient, COMPANY_WALLET, fee), () => {});
    upd({ stage: "relay", ms }); play("proved");
    const r = await api<{ payoutId: number | null; creditId: number | null; notBefore: string | null }>("/v1/relay/withdraw", { method: "POST", json: {
      denomId: sn.denomId, proof, root: toHex32(path.root), nullifierHash: sn.nullifierHash, recipient, fee: fee.toString(), refund: "0", stealth,
      ...(opts.delaySeconds ? { delaySeconds: opts.delaySeconds } : {}), ...(payLink ? { payLink } : {}) } });
    await setStatus(sn.commitment, (n) => { n.status = "spent"; });
    upd({ stage: "confirm", notBefore: r.notBefore });
    let txHash: string | null = null;
    if (r.payoutId && !r.notBefore) { try { const s = await api<{ txHash?: string }>(`/v1/relay/jobs/${sn.nullifierHash}`); txHash = s.txHash ?? null; } catch { /* accepted; status can be checked later */ } }
    upd({ stage: "done", txHash }); play("step");
    return { recipient, payoutId: r.payoutId, creditId: r.creditId, notBefore: r.notBefore, txHash };
  } catch (e) {
    const msg = (e as Error).message;
    await setStatus(sn.commitment, (n) => { if (n.status === "proving") { n.status = "unspent"; n.error = msg; } }).catch(() => {});
    upd({ stage: "error", error: msg }); play("error");
    throw e;
  }
}

/** Greedy pick of unspent notes (largest first) that sum to at most `want`. */
export function pickNotes(notes: local.StoredNote[], symbol: "USDG" | "WETH", want: bigint) {
  const pool = notes.filter((n) => n.status === "unspent" && denomById(n.denomId)?.symbol === symbol)
    .sort((a, b) => (denomById(b.denomId)!.amount > denomById(a.denomId)!.amount ? 1 : -1));
  const picked: local.StoredNote[] = []; let left = want;
  for (const n of pool) { const v = denomById(n.denomId)!.amount; if (v <= left) { picked.push(n); left -= v; } }
  return { picked, left };
}

const ORDER: Stage[] = ["witness", "proving", "relay", "confirm", "done"];
const stepState = (j: Job, s: Stage) => j.stage === "error" ? "todo" : ORDER.indexOf(j.stage) > ORDER.indexOf(s) ? "done" : j.stage === s ? "active" : "todo";

/** Progress card for one withdrawal. */
export function JobCard({ j, i, n }: { j: Job; i: number; n: number }) {
  const s = denomById(j.denomId)!;
  return (
    <Card>
      <div className="mb-4 flex items-center justify-between"><span className="mono">{s.label} {s.symbol}</span><span className="mono-s text-faint">{i + 1} / {n}</span></div>
      <ol aria-live="polite">
        <Step state={stepState(j, "witness")} title="Witness">Rebuilding the Merkle tree locally and checking its root.</Step>
        <Step state={stepState(j, "proving")} title="Proving">{j.stage === "proving" ? <Elapsed t0={j.t0!} /> : j.ms ? <span className="mono">{(j.ms / 1000).toFixed(2)} s</span> : "Groth16 in a background worker."}</Step>
        <Step state={stepState(j, "relay")} title="Relayer">Proof verified, nullifier recorded{j.stealth ? "." : j.notBefore ? ", payout scheduled." : ", payout queued."}</Step>
        <Step state={stepState(j, "confirm")} title={j.stealth ? "Stealth delivery" : j.notBefore ? "Scheduled payout" : "Payout"}>
          {j.stage === "done" && (j.stealth ? <>Announced to a one-time address <Addr a={j.recipient} link={false} />. The recipient finds it by scanning.</>
            : j.notBefore ? <>Sent to <Addr a={j.recipient} /> no earlier than {localTime(Date.parse(j.notBefore) / 1000)}.</>
            : j.txHash ? <TxLink h={j.txHash} /> : <>Queued from the company wallet to <Addr a={j.recipient} />.</>)}
        </Step>
      </ol>
      {j.error && <p className="mt-3 text-danger" role="alert">{j.error} Your note is still unspent.</p>}
    </Card>
  );
}

export function Elapsed({ t0 }: { t0: number }) {
  const [n, setN] = useState(0);
  useEffect(() => { const i = setInterval(() => setN(performance.now() - t0), 100); return () => clearInterval(i); }, [t0]);
  return <span className="mono">{(n / 1000).toFixed(1)} s</span>;
}
