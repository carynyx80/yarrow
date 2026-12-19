import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { privateKeyToAccount } from "viem/accounts";
import { brand } from "@pkg/shared/src/brand";
import { metaAddress, checkAnnouncement } from "@pkg/notes/src/stealth";
import { stealthClaimMessage } from "@pkg/shared/src/messages";
import { assetByAddress } from "@pkg/shared/src/tokens";
import { PageHeader, Card, Eyebrow, Button, Copy, Meter, Empty, Field, Input, Badge, TxLink, useToast } from "../components/ui";
import { NotesGate } from "../components/NotesGate";
import { PaymentLinks } from "../components/CashLinks";
import { useNotesLock } from "../components/Shell";
import { api } from "../lib/api";
import { useWallet } from "../lib/wallet";
import * as local from "../lib/vault";
import { fmtUnits, short } from "../lib/format";
import { play } from "../lib/audio";

type Credit = { id: number; asset: string; amount: string; claimed: boolean; claim_to: string | null; payout_status: string | null; tx_hash: string | null };
type Found = { stealthAddress: string; key: string; credits: Credit[] };
const hex = (b: Uint8Array) => "0x" + Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");

export default function CashReceive() {
  const unlocked = useNotesLock();
  const w = useWallet();
  const toast = useToast();
  const [meta, setMeta] = useState<string | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [scan, setScan] = useState<{ done: number; total: number } | null>(null);
  const [found, setFound] = useState<Found[]>([]);
  const [dest, setDest] = useState("");
  const [busy, setBusy] = useState<number | null>(null);

  useEffect(() => {
    if (!unlocked) return;
    const m = metaAddress(local.stealthKeys(), brand.slug);
    setMeta(m); QRCode.toDataURL(m, { margin: 1, width: 280 }).then(setQr);
  }, [unlocked]);
  useEffect(() => { if (w.address && !dest) setDest(w.address); }, [w.address]); // eslint-disable-line react-hooks/exhaustive-deps

  const runScan = async () => {
    const keys = local.stealthKeys();
    const out: Found[] = []; let from = 0, seen = 0;
    setScan({ done: 0, total: 0 });
    for (;;) {
      const r = await api<{ announcements: { id: number; stealth_address: string; ephemeral_pub_key: string; view_tag: number }[] }>(`/v1/announcements?fromId=${from}&limit=1000`);
      for (const a of r.announcements) {
        const sk = checkAnnouncement(keys, a.ephemeral_pub_key, a.view_tag, a.stealth_address);
        if (sk && !out.some((f) => f.stealthAddress === a.stealth_address)) {
          const c = await api<{ credits: Credit[] }>(`/v1/stealth/${a.stealth_address}/credits`);
          out.push({ stealthAddress: a.stealth_address, key: hex(sk), credits: c.credits });
        }
      }
      seen += r.announcements.length; setScan({ done: seen, total: seen });
      if (r.announcements.length < 1000) break;
      from = r.announcements[r.announcements.length - 1].id;
    }
    setFound(out); setScan(null);
    if (out.length) play("step");
  };

  const move = async (f: Found, c: Credit) => {
    if (!/^0x[0-9a-fA-F]{40}$/.test(dest)) return toast({ text: "Enter a destination address.", tone: "danger" });
    setBusy(c.id);
    try {
      const acct = privateKeyToAccount(f.key as `0x${string}`);
      const signature = await acct.signMessage({ message: stealthClaimMessage(f.stealthAddress, c.id, dest, brand.name) });
      await api("/v1/stealth/claim", { method: "POST", json: { stealthAddress: f.stealthAddress, creditId: c.id, to: dest, signature } });
      toast({ text: "Payout queued to your wallet.", tone: "safe" }); play("sweep");
      await runScan();
    } catch (e) { toast({ text: (e as Error).message, tone: "danger" }); } finally { setBusy(null); }
  };

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Private Cash" title="Receive">Share your meta-address or a payment link. Every payment arrives at a new one-time address only you can recognise.</PageHeader>
      <NotesGate>
        <div className="grid gap-4 md:grid-cols-[320px_1fr]">
          <Card>
            <Eyebrow>Your stealth meta-address</Eyebrow>
            {qr && <img src={qr} alt={`QR code for your stealth meta-address ${meta}`} className="mt-4 w-full rounded-md bg-white p-2" />}
            <p className="mono-s mt-4 break-all">{meta}</p>
            {meta && <div className="mt-3"><Copy text={meta} label="Copy meta-address" /></div>}
          </Card>
          <Card>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <Eyebrow>Incoming</Eyebrow>
              <Button onClick={runScan} busy={!!scan}>Scan for incoming</Button>
            </div>
            <p className="mt-2 text-[13px] text-faint">Your browser downloads the public announcement list and checks each one locally with your viewing key.</p>
            {scan && <div className="mt-4"><Meter value={scan.done} max={Math.max(scan.total, 1)} /><span className="mono-s text-faint">{scan.done} checked</span></div>}
            <div className="mt-4"><Field label="Move funds to"><Input className="mono" value={dest} onChange={(e) => setDest(e.target.value)} placeholder="0x…" /></Field></div>
            <div className="mt-4 space-y-2">
              {!found.length && !scan ? <Empty title="Nothing found yet.">Press scan after someone sends to you.</Empty> : found.flatMap((f) => f.credits.map((c) => {
                const a = assetByAddress(c.asset);
                return (
                  <div key={c.id} className="flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-line px-4 py-3">
                    <div><div className="mono">{fmtUnits(c.amount, a?.decimals ?? 18)} {a?.symbol}</div><div className="mono-s text-faint">at {short(f.stealthAddress)}</div></div>
                    {c.claimed ? <span className="flex items-center gap-2"><Badge tone={c.payout_status === "paid" ? "safe" : "warn"}>{c.payout_status === "paid" ? "paid" : "payout queued"}</Badge><TxLink h={c.tx_hash} /></span>
                      : <Button size="sm" busy={busy === c.id} onClick={() => move(f, c)}>Move to my wallet</Button>}
                  </div>);
              }))}
            </div>
          </Card>
        </div>
        {meta && <PaymentLinks meta={meta} />}
      </NotesGate>
    </div>
  );
}
