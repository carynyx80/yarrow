// Safe guardian: alerts over email (Resend), browser push (Web Push / VAPID) and HMAC-signed webhooks, with retries,
// reminders at 50% and 90% of the delay, request expiry, and one-tap cancel links for withdrawal requests.
import { createHmac, createHash, randomBytes } from "node:crypto";
import * as webpush from "web-push";
import { db, type Q } from "./db";
import { now, bad, lc } from "./util";
import { brand } from "../../../packages/shared/src/brand";
import { assetByAddress } from "../../../packages/shared/src/tokens";
import { GUARDIAN, cancelPath, type GuardianChannel } from "../../../packages/shared/src/safe_v2";

const ALERT_KINDS = new Set<string>(GUARDIAN.alertKinds);
export const siteUrl = () => (process.env.SITE_URL || `https://${brand.domain}`).replace(/\/+$/, "");

// ---------- channel availability ----------
const emailCfg = () => (process.env.RESEND_API_KEY && process.env.ALERT_EMAIL_FROM ? { key: process.env.RESEND_API_KEY, from: process.env.ALERT_EMAIL_FROM } : null);
let vapidSet = "";
function pushCfg() {
  const pub = process.env.VAPID_PUBLIC_KEY, priv = process.env.VAPID_PRIVATE_KEY, subject = process.env.VAPID_SUBJECT;
  if (!pub || !priv || !subject) return null;
  if (vapidSet !== pub + subject) {
    try { webpush.setVapidDetails(subject, pub, priv); vapidSet = pub + subject; } catch (e) { console.error("vapid config invalid:", (e as Error).message); return null; }
  }
  return { publicKey: pub };
}
export function channelsAvailable() {
  return { webhook: true, email: !!emailCfg(), push: !!pushCfg() };
}
export const vapidPublicKey = () => pushCfg()?.publicKey ?? null;

// ---------- one-tap cancel tokens ----------
// token = HMAC(secret, vault|request|salt). Only sha256(token) and the salt are stored, so reminders can re-derive the
// link without the database ever holding the token. Without CANCEL_TOKEN_SECRET a per-process key is used: links in
// alerts sent before a restart keep working (the hash is stored), but later reminders for those requests omit the link.
let processKey: Buffer | null = null;
function tokenKey() {
  const s = process.env.CANCEL_TOKEN_SECRET;
  if (s && s.length >= 32) return Buffer.from(s);
  if (!processKey) { processKey = randomBytes(32); if (process.env.NODE_ENV === "production") console.warn("CANCEL_TOKEN_SECRET unset or short: using a per-process key for cancel links."); }
  return processKey;
}
export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");
const deriveToken = (vault: string, requestId: number, salt: string) =>
  createHmac("sha256", tokenKey()).update(`${brand.slug}/cancel/v1|${lc(vault)}|${requestId}|${salt}`).digest("base64url");
export function mintCancelToken(vault: string, requestId: number) {
  const salt = randomBytes(16).toString("hex");
  const token = deriveToken(vault, requestId, salt);
  return { token, salt, hash: hashToken(token) };
}
/** Re-derive the token for a request, or null if it no longer matches the stored hash (key changed). */
export function tokenFor(vault: string, requestId: number, salt: string | null, hash: string | null) {
  if (!salt || !hash) return null;
  const t = deriveToken(vault, requestId, salt);
  return hashToken(t) === hash ? t : null;
}
export const cancelUrl = (vault: string, requestId: number, token: string) => siteUrl() + cancelPath(vault, requestId, token);

// ---------- subscriptions ----------
const EMAIL_RE = /^[^\s@<>()",;:]{1,64}@[a-z0-9-]+(\.[a-z0-9-]+)+$/i;
const B64URL = /^[A-Za-z0-9_-]+=*$/;
function httpsUrl(s: string, what: string) {
  let u: URL;
  try { u = new URL(s); } catch { throw bad("BAD_TARGET", `${what} is not a valid URL.`); }
  if (u.protocol !== "https:") throw bad("BAD_TARGET", `${what} must use https.`);
  if (/^(localhost|127\.|10\.|192\.168\.|169\.254\.|0\.|\[)/i.test(u.hostname) || u.hostname.endsWith(".internal")) throw bad("BAD_TARGET", `${what} must be a public host.`);
  return u.toString();
}
/** Validate and normalise a subscription target. Called before signature checks so the signed text matches what is stored. */
export function normaliseTarget(channel: string, target: string): string {
  if (!(GUARDIAN.channels as readonly string[]).includes(channel)) throw bad("BAD_CHANNEL", "Channel must be email, push or webhook.");
  const t = String(target ?? "").trim();
  if (t.length > 1000) throw bad("BAD_TARGET", "Target is too long.");
  if (channel === "email") {
    if (!EMAIL_RE.test(t)) throw bad("BAD_TARGET", "That is not an email address.");
    return t.toLowerCase();
  }
  return httpsUrl(t, channel === "push" ? "Push endpoint" : "Webhook");
}

export async function addChannel(c: Q, vault: string, channel: GuardianChannel, target: string, keys?: { p256dh?: string; auth?: string }) {
  const avail = channelsAvailable();
  if (channel === "email" && !avail.email) throw bad("CHANNEL_UNAVAILABLE", "Email alerts aren't enabled on this server yet.");
  if (channel === "push" && !avail.push) throw bad("CHANNEL_UNAVAILABLE", "Push alerts aren't enabled on this server yet.");
  if (channel === "push" && (!keys?.p256dh || !keys?.auth || !B64URL.test(keys.p256dh) || !B64URL.test(keys.auth) || keys.p256dh.length > 200 || keys.auth.length > 100))
    throw bad("BAD_TARGET", "Push subscription keys are missing or malformed.");
  const n = await c.query("SELECT count(*)::int AS n FROM alert_subs WHERE vault=$1 AND channel=$2 AND removed_at IS NULL", [vault, channel]);
  if (n.rows[0].n >= GUARDIAN.maxPerChannel) throw bad("TOO_MANY_CHANNELS", `At most ${GUARDIAN.maxPerChannel} ${channel} alerts per Safe.`);
  const dup = await c.query("SELECT id FROM alert_subs WHERE vault=$1 AND channel=$2 AND target=$3 AND removed_at IS NULL", [vault, channel, target]);
  if (dup.rowCount) {
    if (channel !== "push") throw bad("ALREADY_SUBSCRIBED", "That destination is already subscribed.");
    // Same browser re-subscribing: refresh its keys.
    await c.query("UPDATE alert_subs SET push_p256dh=$2, push_auth=$3 WHERE id=$1", [dup.rows[0].id, keys!.p256dh, keys!.auth]);
    return { id: dup.rows[0].id as number, secret: null };
  }
  const secret = channel === "webhook" ? randomBytes(32).toString("hex") : null;
  const r = await c.query(
    "INSERT INTO alert_subs (vault, channel, target, webhook_url, secret, push_p256dh, push_auth) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id",
    [vault, channel, target, channel === "webhook" ? target : null, secret, keys?.p256dh ?? null, keys?.auth ?? null]);
  return { id: r.rows[0].id as number, secret };
}

/** Legacy unauthenticated webhook route (PUT /v1/alerts/:v). Disabled: channels now need the owner's signature. */
export async function addSubscription(_vault: string, _webhookUrl: string): Promise<string> {
  throw new Error("Alert channels now need the Safe owner's signature. Use the Guardian panel on the Safe page.");
}

/** Soft-remove a channel. The caller queues one last "channel removed" alert to it (see finalNotice), so a thief who
 *  strips your alerts before withdrawing still trips the alert on the way out. */
export async function removeSubscription(c: Q, vault: string, id: number) {
  const r = await c.query("UPDATE alert_subs SET removed_at=now() WHERE vault=$1 AND id=$2 AND removed_at IS NULL RETURNING channel", [vault, id]);
  if (!r.rowCount) throw bad("NO_SUBSCRIPTION", "No such alert channel on this Safe.");
  await c.query("UPDATE alert_deliveries SET status='dropped' WHERE sub_id=$1 AND status IN ('queued','retry')", [id]);
  return { channel: r.rows[0].channel as string };
}
export async function finalNotice(c: Q, subId: number, eventId: number) {
  await c.query("INSERT INTO alert_deliveries (sub_id, event_id, status) VALUES ($1,$2,'queued')", [subId, eventId]);
}
export async function activeChannelCount(c: Q, vault: string) {
  return (await c.query("SELECT count(*)::int AS n FROM alert_subs WHERE vault=$1 AND removed_at IS NULL", [vault])).rows[0].n as number;
}

const maskEmail = (e: string) => { const [u, d] = e.split("@"); return `${u.slice(0, 1)}${"•".repeat(Math.max(1, Math.min(u.length - 1, 4)))}@${d}`; };
const pushLabel = (endpoint: string) => {
  const h = (() => { try { return new URL(endpoint).hostname; } catch { return ""; } })();
  return /google|fcm/.test(h) ? "Chrome / Android" : /mozilla/.test(h) ? "Firefox" : /apple/.test(h) ? "Safari / Apple" : /windows|notify\.windows/.test(h) ? "Edge / Windows" : "Browser";
};
/** Public view: email masked, webhook host only, push endpoint never shown. */
export async function listSubscriptions(vault: string) {
  const { rows } = await db.query(
    `SELECT s.id, s.channel, s.target, s.created_at,
       (SELECT d.status FROM alert_deliveries d WHERE d.sub_id=s.id AND d.status IN ('sent','failed') ORDER BY d.id DESC LIMIT 1) AS last_status,
       (SELECT max(d.sent_at) FROM alert_deliveries d WHERE d.sub_id=s.id) AS last_sent
     FROM alert_subs s WHERE s.vault=$1 AND s.removed_at IS NULL ORDER BY s.id`, [lc(vault)]);
  return rows.map((r) => ({
    id: r.id as number, channel: r.channel as GuardianChannel, createdAt: r.created_at, lastStatus: (r.last_status as string | null) ?? null, lastSentAt: r.last_sent ?? null,
    label: r.channel === "email" ? maskEmail(r.target) : r.channel === "webhook" ? (() => { try { return new URL(r.target).host; } catch { return "webhook"; } })() : pushLabel(r.target),
    endpointHash: r.channel === "push" ? endpointHash(r.target) : undefined,
  }));
}
export const endpointHash = (endpoint: string) => createHash("sha256").update(endpoint).digest("hex").slice(0, 16);

// ---------- queueing ----------
export function notify(eventId: number) {
  queueMicrotask(() => { enqueue(eventId).then(kick).catch((e) => console.error("alert enqueue", e)); });
}
async function enqueue(eventId: number) {
  // Runs after the transaction commits (microtask after the response path), retry until the event row is visible.
  for (let i = 0; i < 10; i++) {
    const ev = await db.query("SELECT vault, kind FROM vault_events WHERE id=$1", [eventId]);
    if (ev.rowCount) {
      if (!ALERT_KINDS.has(ev.rows[0].kind)) return;
      await db.query("INSERT INTO alert_deliveries (sub_id, event_id, status) SELECT id, $1, 'queued' FROM alert_subs WHERE vault=$2 AND removed_at IS NULL", [eventId, ev.rows[0].vault]);
      return;
    }
    await new Promise((r) => setTimeout(r, 200));
  }
}

// ---------- message rendering ----------
const fmtAmount = (raw: string, asset: string) => {
  const a = assetByAddress(asset);
  if (!a) return `${raw} units`;
  const base = 10n ** BigInt(a.decimals), v = BigInt(raw);
  const frac = (v % base).toString().padStart(a.decimals, "0").slice(0, 6).replace(/0+$/, "");
  return `${(v / base).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",")}${frac ? "." + frac : ""} ${a.symbol}`;
};
const when = (unix: number) => new Date(unix * 1000).toISOString().replace("T", " ").slice(0, 16) + " UTC";
const shortAddr = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
const hours = (s: number) => (s % 86400 === 0 ? `${s / 86400} day${s === 86400 ? "" : "s"}` : s % 3600 === 0 ? `${s / 3600} h` : `${Math.round(s / 60)} min`);

export type Rendered = { title: string; body: string; lines: string[]; urgent: boolean; cancelUrl?: string; safeUrl: string; emergencyUrl: string };
export function render(vault: string, kind: string, data: Record<string, any>, req: { asset: string; amount: string; to_address: string; unlock_at: number } | null, token: string | null): Rendered {
  const safeUrl = `${siteUrl()}/safe/${vault}`, emergencyUrl = `${safeUrl}/emergency`;
  const cUrl = token && data.requestId != null ? cancelUrl(vault, Number(data.requestId), token) : undefined;
  const S = `Safe ${shortAddr(vault)}`;
  const base = { safeUrl, emergencyUrl, cancelUrl: cUrl };
  switch (kind) {
    case "WithdrawalRequested": {
      const amt = fmtAmount(data.amount, data.asset);
      return { ...base, urgent: true, title: `Withdrawal requested: ${amt}`,
        body: `${S}: ${amt} to ${shortAddr(data.to)}, unlocks ${when(data.unlockAt)}. Not you? Cancel it now.`,
        lines: [`A withdrawal was requested from ${S}.`, `Amount: ${amt}`, `To: ${data.to}`, `Unlocks: ${when(data.unlockAt)}${data.fast ? " (within the daily limit, fast delay)" : ""}`] };
    }
    case "Reminder": {
      const amt = req ? fmtAmount(req.amount, req.asset) : "a withdrawal";
      return { ...base, urgent: data.percent >= 90, title: `Reminder: ${amt} unlocks soon`,
        body: `${S}: request #${data.requestId} is ${data.percent}% through its delay and unlocks ${when(data.unlockAt)}.`,
        lines: [`Withdrawal #${data.requestId} from ${S} is ${data.percent}% through its delay.`, ...(req ? [`Amount: ${amt}`, `To: ${req.to_address}`] : []), `Unlocks: ${when(data.unlockAt)}`] };
    }
    case "WithdrawalCancelled":
      return { ...base, cancelUrl: undefined, urgent: false, title: `Withdrawal #${data.requestId} cancelled`,
        body: `${S}: request #${data.requestId} was cancelled${data.via === "alert_link" ? " from an alert link" : data.via === "agent" ? ` by the agent "${data.agentName}"` : ""}.`, lines: [`Withdrawal #${data.requestId} on ${S} was cancelled${data.via === "alert_link" ? " using a one-tap link from an alert" : ""}.`] };
    case "WithdrawalExpired":
      return { ...base, urgent: false, title: `Withdrawal #${data.requestId} expired`, body: `${S}: request #${data.requestId} was not executed in time and expired.`, lines: [`Withdrawal #${data.requestId} on ${S} expired without being executed.`] };
    case "DelayChangeProposed":
      return { ...base, urgent: true, title: "Delay decrease proposed", body: `${S}: delay → ${hours(data.delay)} from ${when(data.effectiveAt)}. Not you? Freeze & sweep.`,
        lines: [`Someone with the owner key proposed shortening the delay on ${S} to ${hours(data.delay)}.`, `Takes effect: ${when(data.effectiveAt)}`] };
    case "OwnerChangeProposed":
      return { ...base, urgent: true, title: "Owner change proposed", body: `${S}: new owner ${shortAddr(data.newOwner)} from ${when(data.effectiveAt)}. Not you? Freeze & sweep.`,
        lines: [`Someone with the owner key proposed a new owner for ${S}.`, `New owner: ${data.newOwner}`, `Takes effect: ${when(data.effectiveAt)}`] };
    case "LimitIncreaseProposed": {
      const amt = fmtAmount(data.limit, data.asset);
      return { ...base, urgent: true, title: "Spending limit increase proposed", body: `${S}: daily limit → ${amt} from ${when(data.effectiveAt)}. Not you? Freeze & sweep.`,
        lines: [`Someone with the owner key proposed raising the daily spending limit on ${S}.`, `New limit: ${amt} per 24 hours`, `Takes effect: ${when(data.effectiveAt)}`] };
    }
    case "FastDelayDecreaseProposed":
      return { ...base, urgent: true, title: "Fast delay decrease proposed", body: `${S}: fast delay → ${hours(data.fastDelay)} from ${when(data.effectiveAt)}.`,
        lines: [`Someone with the owner key proposed shortening the fast delay on ${S} to ${hours(data.fastDelay)}.`, `Takes effect: ${when(data.effectiveAt)}`] };
    case "EmergencySweep":
      return { ...base, urgent: true, title: "Safe frozen and swept", body: `${S} was frozen and swept to ${shortAddr(data.newRecipient)} with the recovery key.`,
        lines: [`${S} was frozen and its balances swept to ${data.newRecipient} using the recovery key.`, `Pending withdrawals were cancelled.`] };
    case "GuardianChannelRemoved":
      return { ...base, urgent: true, title: `Alert channel removed (${data.channel})`, body: `${S}: a ${data.channel} alert channel was removed by the owner key. Not you? Freeze & sweep.`,
        lines: [`A ${data.channel} guardian alert channel was removed from ${S} with the owner key.`, `If you did not do this, the owner key may be compromised: freeze and sweep with your recovery words.`] };
    case "AgentFlagged":
      return { ...base, urgent: true, title: `Agent flagged withdrawal #${data.requestId}`, body: `${S}: "${data.agentName}" matched rule ${data.rule} on request #${data.requestId}. Not you? Cancel it now.`,
        lines: [`The automation agent "${data.agentName}" flagged withdrawal #${data.requestId} on ${S} (rule ${data.rule}).`, `If you did not make this request, cancel it now.`] };
    case "AgentInstalled":
      return { ...base, urgent: true, title: `Agent added to your Safe`, body: `${S}: "${data.agentName}" now watches withdrawals. It can cancel or alert, never move funds.`,
        lines: [`The automation agent "${data.agentName}" was added to ${S} with the owner key.`, `Agents can cancel withdrawal requests or send alerts. They cannot move funds.`] };
    case "GuardianTest":
      return { ...base, urgent: false, title: `${brand.name} test alert`, body: `${S}: guardian alerts reach this channel.`, lines: [`This is a test alert for ${S}. Alerts reach this channel.`] };
    default:
      return { ...base, urgent: false, title: `${brand.name} Safe event`, body: `${S}: ${kind}`, lines: [`${kind} on ${S}.`] };
  }
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
function emailBody(m: Rendered) {
  const text = [...m.lines, "",
    ...(m.cancelUrl ? [`Cancel this withdrawal (one tap, no wallet needed):`, m.cancelUrl, ""] : []),
    `If this wasn't you, freeze and sweep now: ${m.emergencyUrl}`, `Open the Safe: ${m.safeUrl}`, "",
    `You get this because the Safe owner added this address as a guardian alert. The owner can remove it from the Safe page.`].join("\n");
  const btn = (href: string, label: string, primary: boolean) =>
    `<a href="${esc(href)}" style="display:inline-block;padding:12px 18px;border-radius:10px;text-decoration:none;font-weight:600;${primary ? "background:#E0604F;color:#fff" : "border:1px solid #ccc;color:#111"}">${esc(label)}</a>`;
  const html = `<!doctype html><div style="font:15px/1.5 system-ui,-apple-system,sans-serif;color:#111;max-width:520px">
<p style="font:13px ui-monospace,monospace;color:#666;margin:0 0 12px">${esc(brand.name)} Safe guardian</p>
<h1 style="font:26px Georgia,serif;margin:0 0 16px">${esc(m.title)}</h1>
${m.lines.map((l) => `<p style="margin:0 0 6px">${esc(l)}</p>`).join("")}
<p style="margin:20px 0 8px">${m.cancelUrl ? btn(m.cancelUrl, "Cancel this withdrawal", true) + "&nbsp; " : ""}${btn(m.emergencyUrl, "Freeze & sweep", !m.cancelUrl)}</p>
<p style="font-size:13px;color:#666;margin-top:20px">If this wasn't you, freeze and sweep with your recovery words. <a href="${esc(m.safeUrl)}" style="color:#666">Open the Safe</a>.<br>You get this because the Safe owner added this address as a guardian alert.</p></div>`;
  return { text, html };
}

// ---------- delivery ----------
class Permanent extends Error {}
async function sendEmail(to: string, m: Rendered, deliveryId: number) {
  const cfg = emailCfg();
  if (!cfg) throw new Permanent("email channel not configured");
  const { text, html } = emailBody(m);
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST", signal: AbortSignal.timeout(10_000),
    headers: { authorization: `Bearer ${cfg.key}`, "content-type": "application/json", "idempotency-key": `${brand.slug}-alert-${deliveryId}` },
    body: JSON.stringify({ from: cfg.from, to: [to], subject: `${brand.name}: ${m.title}`, text, html }),
  });
  if (!res.ok) { const e = `Resend HTTP ${res.status}`; if (res.status === 422 || res.status === 403) throw new Permanent(e); throw new Error(e); }
}
async function sendPush(sub: { id: number; target: string; push_p256dh: string; push_auth: string }, m: Rendered) {
  if (!pushCfg()) throw new Permanent("push channel not configured");
  const payload = JSON.stringify({ title: m.title, body: m.body, url: m.cancelUrl ?? m.safeUrl, emergencyUrl: m.emergencyUrl, urgent: m.urgent, hasCancel: !!m.cancelUrl });
  try {
    await webpush.sendNotification({ endpoint: sub.target, keys: { p256dh: sub.push_p256dh, auth: sub.push_auth } }, payload, { TTL: 24 * 3600, urgency: m.urgent ? "high" : "normal", timeout: 10_000 });
  } catch (e) {
    const code = (e as { statusCode?: number }).statusCode;
    if (code === 404 || code === 410) { await db.query("UPDATE alert_subs SET removed_at=now() WHERE id=$1 AND removed_at IS NULL", [sub.id]); throw new Permanent(`push subscription gone (${code})`); }
    throw new Error(code ? `push HTTP ${code}` : (e as Error).message);
  }
}
async function sendWebhook(url: string, secret: string, r: { vault: string; kind: string; data: unknown; created_at: unknown }, m: Rendered) {
  const body = JSON.stringify({ product: brand.name, vault: r.vault, kind: r.kind, data: r.data, at: r.created_at, title: m.title, text: m.body,
    emergencyUrl: m.emergencyUrl, cancelUrl: m.cancelUrl, safeUrl: m.safeUrl });
  const sig = createHmac("sha256", secret).update(body).digest("hex");
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json", "x-signature-sha256": sig }, body, signal: AbortSignal.timeout(10_000), redirect: "manual" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
}

let delivering: Promise<void> | null = null;
let again = false;
/** Deliver queued alerts now (one runner per process; a call while running schedules one more pass). */
export function kick(): Promise<void> {
  if (delivering) { again = true; return delivering; }
  delivering = (async () => {
    try { do { again = false; await deliver(); } while (again); } finally { delivering = null; }
  })().catch((e) => console.error("alert deliver", e));
  return delivering;
}

async function deliver() {
  const { rows } = await db.query(
    `SELECT d.id, d.attempts, s.id AS sub_id, s.channel, s.target, s.webhook_url, s.secret, s.push_p256dh, s.push_auth, e.vault, e.kind, e.data, e.created_at FROM alert_deliveries d
     JOIN alert_subs s ON s.id=d.sub_id JOIN vault_events e ON e.id=d.event_id
     WHERE d.status IN ('queued','retry') AND d.next_at <= now() ORDER BY d.id LIMIT 50`);
  const reqCache = new Map<string, any>();
  for (const r of rows) {
    let req: any = null, token: string | null = null;
    if (r.data?.requestId != null) {
      const k = `${r.vault}:${r.data.requestId}`;
      if (!reqCache.has(k)) reqCache.set(k, (await db.query("SELECT asset, amount::text, to_address, unlock_at, cancel_salt, cancel_token_hash FROM vault_requests WHERE vault=$1 AND request_id=$2", [r.vault, r.data.requestId])).rows[0] ?? null);
      req = reqCache.get(k);
      if (req && r.kind !== "WithdrawalCancelled") token = tokenFor(r.vault, Number(r.data.requestId), req.cancel_salt, req.cancel_token_hash);
    }
    const m = render(r.vault, r.kind, r.data, req ? { ...req, unlock_at: Number(req.unlock_at) } : null, token);
    try {
      if (r.channel === "email") await sendEmail(r.target, m, r.id);
      else if (r.channel === "push") await sendPush({ id: r.sub_id, target: r.target, push_p256dh: r.push_p256dh, push_auth: r.push_auth }, m);
      else await sendWebhook(r.webhook_url ?? r.target, r.secret, r, m);
      await db.query("UPDATE alert_deliveries SET status='sent', sent_at=now(), attempts=attempts+1, last_error=NULL WHERE id=$1", [r.id]);
    } catch (e) {
      const attempts = r.attempts + 1;
      const failed = e instanceof Permanent || attempts >= 5;
      await db.query(`UPDATE alert_deliveries SET status=$2, attempts=$3, last_error=$4, next_at=now() + ($5 || ' seconds')::interval WHERE id=$1`,
        [r.id, failed ? "failed" : "retry", attempts, String((e as Error).message).slice(0, 200), String(30 * 2 ** attempts)]);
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
  for (const r of exp.rows) {
    const ev = await db.query("INSERT INTO vault_events (vault, kind, data) VALUES ($1,'WithdrawalExpired',$2) RETURNING id", [r.vault, { requestId: r.request_id }]);
    notify(ev.rows[0].id);
  }
}

export async function watcherStats() {
  const { rows } = await db.query("SELECT status, count(*)::int AS n FROM alert_deliveries GROUP BY status");
  const m = Object.fromEntries(rows.map((r) => [r.status, r.n]));
  return { pendingAlerts: (m.queued ?? 0) + (m.retry ?? 0), failedAlerts: m.failed ?? 0, sentAlerts: m.sent ?? 0 };
}

export function startWatcher() {
  const tick = async () => {
    try { await reminders(); await kick(); } catch (e) { console.error("watcher", e); }
    setTimeout(tick, 15_000);
  };
  setTimeout(tick, 3000);
}
