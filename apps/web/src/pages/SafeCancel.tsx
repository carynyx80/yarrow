// /safe/:vault/cancel?req=<id>&token=<token>: one-tap cancel from a guardian alert. Works without a wallet: the token
// in the link can cancel this one pending request and nothing else.
import { useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { assetByAddress } from "@pkg/shared/src/tokens";
import { Card, Eyebrow, Button, Addr, Badge, LoadingRows } from "../components/ui";
import { CountdownRing } from "../components/CountdownRing";
import { api, useApi } from "../lib/api";
import { fmtUnits, localTime, short } from "../lib/format";
import { play, unlockAudio } from "../lib/audio";

type Info = { vault: string; requestId: number; asset: string; amount: string; to: string; requestedAt: number; unlockAt: number; expiresAt: number;
  fast: boolean; status: "pending" | "cancelled" | "executed" | "expired"; cancelledViaLink: boolean; vaultState: string };

export default function SafeCancel() {
  const { vault = "" } = useParams();
  const [q] = useSearchParams();
  const req = q.get("req") ?? "", token = q.get("token") ?? "";
  const valid = /^0x[0-9a-fA-F]{40}$/.test(vault) && /^\d+$/.test(req) && token.length > 0;
  const info = useApi<Info>(valid ? `/v1/safe/${vault}/cancel?req=${req}&token=${encodeURIComponent(token)}` : null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<null | { status: string; already: boolean }>(null);
  const [err, setErr] = useState<string | null>(null);

  const cancel = async () => {
    setBusy(true); setErr(null); unlockAudio();
    try {
      const r = await api<{ status: string; already: boolean }>(`/v1/safe/${vault}/cancel`, { method: "POST", json: { req: Number(req), token } });
      setDone(r); play(r.status === "cancelled" && !r.already ? "cancel" : "step"); info.reload();
    } catch (e) { setErr((e as Error).message); play("error"); }
    finally { setBusy(false); }
  };

  const emergency = (
    <div className="rounded-[14px] border border-danger/40 bg-danger/5 p-4">
      <div className="font-semibold">If this wasn't you, freeze and sweep now.</div>
      <p className="mt-1 text-[14px] text-muted">Cancelling stops this one withdrawal. Whoever requested it holds your owner key and can request again. Your recovery words move everything to a fresh address and freeze the Safe.</p>
      <Link to={`/safe/${vault}/emergency`} className="mt-3 inline-block"><Button variant="danger">Freeze &amp; sweep</Button></Link>
    </div>
  );

  if (!valid) return <Frame><Problem title="This link is incomplete." body="Open the full link from your alert. It needs the request number and the token." vault={vault} /></Frame>;
  if (info.loading) return <Frame><LoadingRows n={4} /></Frame>;
  if (info.error) {
    const invalid = info.error.code === "LINK_INVALID" || info.error.code === "BAD_INPUT";
    return <Frame><Problem title={invalid ? "This cancel link isn't valid." : "Couldn't load this request."}
      body={invalid ? "The token doesn't match this request. Open the link from the latest alert, or cancel from the Safe page with your owner wallet." : info.error.message} vault={vault} retry={invalid ? undefined : info.reload} /></Frame>;
  }
  const d = info.data!;
  const a = assetByAddress(d.asset);
  const amount = `${fmtUnits(d.amount, a?.decimals ?? 18)} ${a?.symbol ?? ""}`;
  const justCancelled = done?.status === "cancelled" && !done.already;
  const status = d.status;

  return (
    <Frame>
      <Card>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <Eyebrow>Withdrawal #{d.requestId} · Safe {short(d.vault)}</Eyebrow>
            <div className="num-hero mt-2 break-words">{amount}</div>
          </div>
          <Badge tone={status === "pending" ? "warn" : status === "cancelled" ? "safe" : "neutral"}>{status}</Badge>
        </div>
        <div className="mt-6 flex flex-col gap-6 sm:flex-row sm:items-center">
          {status === "pending" && <div className="shrink-0 self-center"><CountdownRing start={d.requestedAt} end={d.unlockAt} label="until unlock" /></div>}
          <dl className="min-w-0 flex-1 space-y-3 text-[14px]">
            <div className="flex justify-between gap-3"><dt className="text-muted">To</dt><dd><Addr a={d.to} /></dd></div>
            <div className="flex justify-between gap-3"><dt className="text-muted">Requested</dt><dd className="mono text-right">{localTime(d.requestedAt)}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-muted">Unlocks</dt><dd className="mono text-right">{localTime(d.unlockAt)}</dd></div>
            {d.fast && <div className="flex justify-between gap-3"><dt className="text-muted">Delay</dt><dd className="text-right">fast (within the daily limit)</dd></div>}
          </dl>
        </div>

        <div className="mt-8" aria-live="polite">
          {status === "pending" ? (
            <>
              <Button size="lg" variant="danger" className="w-full" busy={busy} onClick={cancel}>Cancel this withdrawal</Button>
              <p className="mt-3 text-center text-[13px] text-faint">No wallet needed. This link can only cancel this one request.</p>
              {err && <p className="mt-3 text-center text-danger" role="alert">{err}</p>}
            </>
          ) : status === "cancelled" ? (
            <div className="rounded-[14px] border border-safe/40 bg-safe/5 p-4 text-center">
              <div className="display-m text-safe">{justCancelled ? "Withdrawal cancelled." : "Already cancelled."}</div>
              <p className="mt-1 text-[14px] text-muted">{justCancelled ? "Nothing will be paid out for this request." : d.cancelledViaLink ? "This request was cancelled from an alert link. Nothing will be paid out." : "This request was cancelled. Nothing will be paid out."}</p>
            </div>
          ) : (
            <div className="rounded-[14px] border border-line p-4 text-center">
              <div className="display-m">{status === "executed" ? "Already executed." : "Expired."}</div>
              <p className="mt-1 text-[14px] text-muted">{status === "executed" ? "This withdrawal was executed, so it can no longer be cancelled." : "This request passed its execution window without being executed. Nothing was paid out."}</p>
            </div>
          )}
        </div>
      </Card>
      {d.vaultState !== "frozen" && emergency}
      <p className="text-center text-[13px] text-faint"><Link to={`/safe/${d.vault}`} className="underline decoration-line underline-offset-4 hover:decoration-accent">Open the Safe</Link></p>
    </Frame>
  );
}

function Frame({ children }: { children: React.ReactNode }) {
  return <div className="mx-auto max-w-[560px] space-y-5"><h1 className="display-l">Cancel withdrawal</h1>{children}</div>;
}
function Problem({ title, body, vault, retry }: { title: string; body: string; vault: string; retry?: () => void }) {
  const ok = /^0x[0-9a-fA-F]{40}$/.test(vault);
  return (
    <Card>
      <div className="display-m">{title}</div>
      <p className="mt-2 text-muted">{body}</p>
      <div className="mt-5 flex flex-wrap gap-2">
        {retry && <Button variant="ghost" onClick={retry}>Try again</Button>}
        {ok && <Link to={`/safe/${vault}`}><Button variant="ghost">Open the Safe</Button></Link>}
        {ok && <Link to={`/safe/${vault}/emergency`}><Button variant="danger">Freeze &amp; sweep</Button></Link>}
      </div>
    </Card>
  );
}
