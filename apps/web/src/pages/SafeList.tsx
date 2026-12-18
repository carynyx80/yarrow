import { Link } from "react-router-dom";
import { PageHeader, Card, Button, Badge, Empty, LoadingRows, ErrorState } from "../components/ui";
import { useApi } from "../lib/api";
import { useWallet } from "../lib/wallet";
import { humanDelay, short } from "../lib/format";

export default function SafeList() {
  const w = useWallet();
  const r = useApi<{ vaults: { id: string; state: string; delay: number; created_at: string }[] }>(w.address ? `/v1/safes/${w.address}` : null);
  return (
    <div>
      <PageHeader eyebrow="Savings behind a delay" title="Your Safes" actions={w.address && <Link to="/safe/new"><Button>Create a Safe</Button></Link>}>
        Withdrawals wait out a delay. Your offline recovery key can freeze and sweep at any time.
      </PageHeader>
      {!w.address ? <Empty title="Connect your wallet" action={<Button onClick={() => w.connect().catch(() => {})}>Connect</Button>}>Your wallet address becomes the Safe owner. You can try the <Link className="underline" to="/simulator">simulator</Link> without one.</Empty>
        : r.loading ? <LoadingRows /> : r.error ? <ErrorState error={r.error} retry={r.reload} />
        : !r.data?.vaults.length ? <Empty title="No Safe yet." action={<Link to="/safe/new"><Button>Create your Safe</Button></Link>}>Setting one up takes about three minutes, including writing down your recovery words.</Empty>
        : (
          <div className="grid gap-4 md:grid-cols-2">
            {r.data.vaults.map((v) => (
              <Link key={v.id} to={`/safe/${v.id}`}><Card lift>
                <div className="flex items-center justify-between"><span className="mono text-[15px]">{short(v.id)}</span><Badge tone={v.state === "frozen" ? "danger" : "safe"}>{v.state}</Badge></div>
                <div className="mt-3 text-muted">Delay {humanDelay(v.delay)} · created {new Date(v.created_at).toLocaleDateString()}</div>
              </Card></Link>
            ))}
          </div>
        )}
    </div>
  );
}
