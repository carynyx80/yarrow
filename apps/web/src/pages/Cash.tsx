import { Link } from "react-router-dom";
import { PageHeader, Card, Eyebrow, Button, Badge, LoadingRows, ErrorState } from "../components/ui";
import { NotesGate } from "../components/NotesGate";
import { useNotesLock } from "../components/Shell";
import { useApi } from "../lib/api";
import * as local from "../lib/vault";
import { fmtUnits } from "../lib/format";
import { copy } from "@pkg/shared/src/copy";
import type { DenomStat } from "../lib/cash";

export default function Cash() {
  const d = useApi<DenomStat[]>("/v1/pool/denominations", 30_000);
  useNotesLock();
  const notes = local.current()?.notes ?? [];
  const unspent = notes.filter((n) => n.status === "unspent");
  const unbacked = notes.some((n) => !n.backedUp && n.status === "unspent");
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Shielded USDG and WETH" title="Private Cash" actions={<><Link to="/cash/deposit"><Button>Deposit</Button></Link><Link to="/cash/send"><Button variant="ghost">Send</Button></Link><Link to="/cash/receive"><Button variant="ghost">Receive</Button></Link></>}>
        Fixed-size notes. A zero-knowledge proof withdraws a note without revealing which deposit it came from.
      </PageHeader>
      {unbacked && <Link to="/cash/notes" className="block rounded-[14px] border border-warn/50 bg-warn/5 p-4 text-warn">You have notes that are not in a backup yet. Back up your notes.</Link>}
      <NotesGate>
        <div className="grid gap-4 sm:grid-cols-2">
          {(["USDG", "WETH"] as const).map((s) => {
            const ds = d.data?.filter((x) => x.symbol === s) ?? [];
            const total = unspent.reduce((acc, n) => { const x = ds.find((y) => y.denomId === n.denomId); return x ? acc + BigInt(x.amount) : acc; }, 0n);
            return <Card key={s}><Eyebrow>{s} in notes</Eyebrow><div className="num-hero mt-2">{fmtUnits(total, s === "USDG" ? 6 : 18)}</div><div className="mono-s mt-1 text-faint">{unspent.filter((n) => ds.some((y) => y.denomId === n.denomId)).length} unspent notes</div></Card>;
          })}
        </div>
      </NotesGate>
      <Card>
        <div className="flex items-center justify-between"><Eyebrow>Anonymity sets</Eyebrow><Link to="/cash/notes" className="label text-accent underline">Manage notes</Link></div>
        {d.loading ? <div className="mt-4"><LoadingRows /></div> : d.error ? <div className="mt-4"><ErrorState error={d.error} retry={d.reload} /></div> : (
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {d.data!.map((x) => (
              <div key={x.denomId} className="rounded-[10px] border border-line p-3">
                <div className="mono">{x.label} <span className="text-faint">{x.symbol}</span></div>
                <div className="mt-1 flex items-center gap-2"><span className="mono-s text-muted">{x.anonymitySet} deposits</span>{x.depositsPaused && <Badge tone="warn">paused</Badge>}</div>
              </div>))}
          </div>
        )}
        <p className="mt-4 text-[13px] text-faint">{copy.pqHonest}</p>
      </Card>
    </div>
  );
}
