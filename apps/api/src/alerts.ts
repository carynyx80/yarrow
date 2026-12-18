// Safe watcher: webhook alerts (HMAC-signed) with retries, reminders at 50% and 90% of the delay, request expiry.
import { createHmac, randomBytes } from "node:crypto";
import { db } from "./db";
import { now } from "./util";
import { brand } from "../../../packages/shared/src/brand";

const ALERT_KINDS = new Set(["WithdrawalRequested", "DelayChangeProposed", "OwnerChangeProposed", "EmergencySweep", "Reminder"]);
const siteUrl = () => process.env.SITE_URL ?? "";

export function notify(eventId: number) {
  queueMicrotask(() => { enqueue(eventId).catch((e) => console.error("alert enqueue", e)); });
}
async function enqueue(eventId: number) {
  // Runs after the transaction commits (microtask after the response path), retry until the event row is visible.
  for (let i = 0; i < 5; i++) {
    const ev = await db.query("SELECT vault, kind FROM vault_events WHERE id=$1", [eventId]);
    if (ev.rowCount) {
      if (!ALERT_KINDS.has(ev.rows[0].kind)) return;
      await db.query("INSERT INTO alert_deliveries (sub_id, event_id, status) SELECT id, $1, 'queued' FROM alert_subs WHERE vault=$2", [eventId, ev.rows[0].vault]);
      return;
    }
    await new Promise((r) => setTimeout(r, 200));
  }
}

export async function addSubscription(vault: string, webhookUrl: string) {
  const url = new URL(webhookUrl);
  if (url.protocol !== "https:") throw new Error("Webhook must use https.");
  const secret = randomBytes(32).toString("hex");
  await db.query("INSERT INTO alert_subs (vault, webhook_url, secret) VALUES ($1,$2,$3)", [vault, url.toString(), secret]);
  return secret;
}

async function deliver() {
  const { rows } = await db.query(
    `SELECT d.id, d.attempts, s.webhook_url, s.secret, e.vault, e.kind, e.data, e.created_at FROM alert_deliveries d
     JOIN alert_subs s ON s.id=d.sub_id JOIN vault_events e ON e.id=d.event_id
     WHERE d.status IN ('queued','retry') AND d.next_at <= now() ORDER BY d.id LIMIT 20`);
  for (const r of rows) {
    const body = JSON.stringify({ product: brand.name, vault: r.vault, kind: r.kind, data: r.data, at: r.created_at,
      emergencyUrl: siteUrl() ? `${siteUrl()}/safe/${r.vault}/emergency` : undefined });
    const sig = createHmac("sha256", r.secret).update(body).digest("hex");
    try {
      const res = await fetch(r.webhook_url, { method: "POST", headers: { "content-type": "application/json", "x-signature-sha256": sig }, body, signal: AbortSignal.timeout(10_000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      await db.query("UPDATE alert_deliveries SET status='sent', sent_at=now(), attempts=attempts+1 WHERE id=$1", [r.id]);
    } catch (e) {
      const attempts = r.attempts + 1;
      await db.query(`UPDATE alert_deliveries SET status=$2, attempts=$3, last_error=$4, next_at=now() + ($5 || ' seconds')::interval WHERE id=$1`,
        [r.id, attempts >= 5 ? "failed" : "retry", attempts, String((e as Error).message).slice(0, 200), String(30 * 2 ** attempts)]);
    }
  }
}

async function reminders() {
  const t = now();
  const { rows } = await db.query("SELECT * FROM vault_requests WHERE status='pending' AND unlock_at > $1 AND reminded < 2", [t]);
  for (const r of rows) {
    const span = Number(r.unlock_at) - Number(r.requested_at);
    const frac = (t - Number(r.requested_at)) / span;
    const due = frac >= 0.9 ? 2 : frac >= 0.5 ? 1 : 0;
    if (due > r.reminded) {
      await db.query("UPDATE vault_requests SET reminded=$3 WHERE vault=$1 AND request_id=$2", [r.vault, r.request_id, due]);
      const ev = await db.query("INSERT INTO vault_events (vault, kind, data) VALUES ($1,'Reminder',$2) RETURNING id",
        [r.vault, { requestId: r.request_id, percent: due === 2 ? 90 : 50, unlockAt: Number(r.unlock_at) }]);
      notify(ev.rows[0].id);
    }
  }
  const exp = await db.query("UPDATE vault_requests SET status='expired' WHERE status='pending' AND expires_at < $1 RETURNING vault, request_id", [t]);
  for (const r of exp.rows) await db.query("INSERT INTO vault_events (vault, kind, data) VALUES ($1,'WithdrawalExpired',$2)", [r.vault, { requestId: r.request_id }]);
}

export async function watcherStats() {
  const { rows } = await db.query("SELECT status, count(*)::int AS n FROM alert_deliveries GROUP BY status");
  const m = Object.fromEntries(rows.map((r) => [r.status, r.n]));
  return { pendingAlerts: (m.queued ?? 0) + (m.retry ?? 0), failedAlerts: m.failed ?? 0, sentAlerts: m.sent ?? 0 };
}

export function startWatcher() {
  const tick = async () => {
    try { await reminders(); await deliver(); } catch (e) { console.error("watcher", e); }
    setTimeout(tick, 15_000);
  };
  setTimeout(tick, 3000);
}
