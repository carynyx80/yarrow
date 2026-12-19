// Safe guardian alerts (owner-signed channels, one-tap cancel) and spending limits, against Postgres with real signatures.
import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import { privateKeyToAccount, generatePrivateKey } from "viem/accounts";
import * as webpush from "web-push";
import { db, migrate } from "../apps/api/src/db";
import * as safe from "../apps/api/src/safe";
import { listSubscriptions, channelsAvailable, render } from "../apps/api/src/alerts";
import { ownerMessage } from "../packages/shared/src/messages";
import { verifyChain } from "../apps/api/src/ledger";
import { buildTree, hex } from "../packages/pq/src/wots";
import { toHex32 } from "../packages/notes/src/field";

const USDG = "0x5fc5360d0400a0fd4f2af552add042d716f1d168";
const WETH = "0x0bd7d308f8e1639fab988df18a8011f41eacad73";
const now = () => Math.floor(Date.now() / 1000);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type Sent = { url: string; body: any; headers: Record<string, string> };
const sent: Sent[] = [];
const realFetch = globalThis.fetch;

beforeAll(async () => {
  await db.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
  await migrate();
  process.env.SITE_URL = "https://app.test";
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    sent.push({ url: String(url), body: JSON.parse(String(init.body)), headers: init.headers as Record<string, string> });
    return new Response("{}", { status: 200 });
  });
});
afterAll(() => { vi.stubGlobal("fetch", realFetch); });

let saltN = 1000n;
async function makeSafe(delay = 24 * 3600) {
  const owner = privateKeyToAccount(generatePrivateKey());
  const salt = toHex32(saltN++);
  const vault = safe.predictVault(owner.address, salt);
  const tree = buildTree(crypto.getRandomValues(new Uint8Array(32)), 4663, vault, 0);
  const createMsg = { action: "create_vault", vault, owner: owner.address.toLowerCase(), recoveryRoot: hex(tree.root), delay, userSalt: salt };
  const issuedAt = now();
  await safe.create({ owner: owner.address, userSalt: salt, recoveryRoot: hex(tree.root), delay, issuedAt, signature: await owner.signMessage({ message: ownerMessage(createMsg as never, issuedAt, "Yarrow") }) });
  await db.query("INSERT INTO vault_balances VALUES ($1,$2,$3)", [vault, USDG, "1000000000"]);
  /** Sign `{action, vault, nonce, ...signed}` with `signer` (default owner) and submit with `extra` unsigned fields. */
  const act = async (kind: string, action: string, signed: Record<string, unknown>, o: { signer?: typeof owner; extra?: Record<string, unknown> } = {}) => {
    const nonce = (await safe.getVault(vault)).ownerNonce;
    const a = { action, vault, nonce, ...signed };
    const t = now();
    const signature = await (o.signer ?? owner).signMessage({ message: ownerMessage(a as never, t, "Yarrow") });
    return safe.ownerAction(kind, { vault, nonce, ...signed, ...o.extra, issuedAt: t, signature }) as Promise<any>;
  };
  const request = (amount: string) => act("request", "request_withdrawal", { asset: USDG, amount, to: "0x00000000000000000000000000000000000000aa" });
  return { owner, vault, act, request };
}

async function waitFor<T>(fn: () => T | undefined | false, ms = 4000): Promise<T> {
  const end = Date.now() + ms;
  for (;;) { const v = fn(); if (v) return v; if (Date.now() > end) throw new Error("timed out"); await sleep(50); }
}

describe("guardian channels", { timeout: 60000 }, () => {
  it("needs the owner's signature, reports unavailable channels honestly, masks destinations", async () => {
    const { vault, act } = await makeSafe();
    delete process.env.RESEND_API_KEY; delete process.env.ALERT_EMAIL_FROM; delete process.env.VAPID_PUBLIC_KEY;
    expect(channelsAvailable()).toEqual({ webhook: true, email: false, push: false });
    await expect(act("guardian_subscribe", "guardian_subscribe", { channel: "email", target: "me@example.com" })).rejects.toMatchObject({ code: "CHANNEL_UNAVAILABLE" });

    process.env.RESEND_API_KEY = "re_test_key"; process.env.ALERT_EMAIL_FROM = "Yarrow <alerts@example.com>";
    const attacker = privateKeyToAccount(generatePrivateKey());
    await expect(act("guardian_subscribe", "guardian_subscribe", { channel: "email", target: "thief@example.com" }, { signer: attacker })).rejects.toMatchObject({ code: "BAD_SIGNATURE" });
    // signature for one address cannot attach another
    const nonce = (await safe.getVault(vault)).ownerNonce, t = now();
    await expect(safe.ownerAction("guardian_subscribe", { vault, nonce, channel: "email", target: "thief@example.com", issuedAt: t,
      signature: await attacker.signMessage({ message: ownerMessage({ action: "guardian_subscribe", vault, nonce, channel: "email", target: "me@example.com" }, t, "Yarrow") }) })).rejects.toMatchObject({ code: "BAD_SIGNATURE" });
    expect(await listSubscriptions(vault)).toHaveLength(0);

    await act("guardian_subscribe", "guardian_subscribe", { channel: "email", target: "me@example.com" });
    await expect(act("guardian_subscribe", "guardian_subscribe", { channel: "email", target: "me@example.com" })).rejects.toMatchObject({ code: "ALREADY_SUBSCRIBED" });
    await expect(act("guardian_subscribe", "guardian_subscribe", { channel: "webhook", target: "http://example.com/x" })).rejects.toMatchObject({ code: "BAD_TARGET" });
    const wh = await act("guardian_subscribe", "guardian_subscribe", { channel: "webhook", target: "https://hooks.example.com/yarrow" });
    expect(wh.secret).toMatch(/^[0-9a-f]{64}$/);

    // push: needs VAPID env and subscription keys
    const vk = webpush.generateVAPIDKeys();
    process.env.VAPID_PUBLIC_KEY = vk.publicKey; process.env.VAPID_PRIVATE_KEY = vk.privateKey; process.env.VAPID_SUBJECT = "mailto:ops@example.com";
    expect(channelsAvailable().push).toBe(true);
    await expect(act("guardian_subscribe", "guardian_subscribe", { channel: "push", target: "https://push.example.com/abc" })).rejects.toMatchObject({ code: "BAD_TARGET" });
    delete process.env.VAPID_PUBLIC_KEY; // keep push off for the delivery tests below

    const subs = await listSubscriptions(vault);
    expect(subs.map((s) => s.label)).toEqual(["m•@example.com", "hooks.example.com"]);
    expect(JSON.stringify(subs)).not.toContain("me@example.com");

    // removal is owner-signed and the removed channel gets one last notice
    sent.length = 0;
    await expect(act("guardian_unsubscribe", "guardian_unsubscribe", { subscription: subs[0].id }, { signer: attacker })).rejects.toMatchObject({ code: "BAD_SIGNATURE" });
    await act("guardian_unsubscribe", "guardian_unsubscribe", { subscription: subs[0].id });
    const notice = await waitFor(() => sent.find((s) => s.url.includes("resend")));
    expect(notice.body.to).toEqual(["me@example.com"]);
    expect(notice.body.subject).toContain("Alert channel removed");
    await waitFor(() => sent.find((s) => s.url.includes("hooks.example.com")));
    expect(await listSubscriptions(vault)).toHaveLength(1);

    // test alert
    sent.length = 0;
    await act("guardian_test", "guardian_test", {});
    const tst = await waitFor(() => sent.find((s) => s.url.includes("hooks.example.com")));
    expect(tst.body.kind).toBe("GuardianTest");
  });

  it("test alert needs a channel", async () => {
    const { act } = await makeSafe();
    await expect(act("guardian_test", "guardian_test", {})).rejects.toMatchObject({ code: "NO_CHANNELS" });
  });
});

describe("one-tap cancel", { timeout: 60000 }, () => {
  it("alerts carry a single-use link that cancels only its request", async () => {
    process.env.RESEND_API_KEY = "re_test_key"; process.env.ALERT_EMAIL_FROM = "Yarrow <alerts@example.com>";
    const { vault, act, request } = await makeSafe();
    await act("guardian_subscribe", "guardian_subscribe", { channel: "email", target: "me@example.com" });
    await act("guardian_subscribe", "guardian_subscribe", { channel: "webhook", target: "https://hooks.example.com/c" });
    sent.length = 0;
    await request("1000000");
    await request("2000000");
    const mails = await waitFor(() => { const m = sent.filter((s) => s.url.includes("resend") && s.body.subject.includes("Withdrawal requested")); return m.length === 2 && m; });
    const hooks = await waitFor(() => { const h = sent.filter((s) => s.url.includes("hooks.example.com") && s.body.kind === "WithdrawalRequested"); return h.length === 2 && h; });
    const linkOf = (text: string) => new URL(text.match(/https:\/\/app\.test\/safe\/\S+\/cancel\?\S+/)![0]);
    const byReq = (id: number) => linkOf(mails.find((m) => linkOf(m.body.text).searchParams.get("req") === String(id))!.body.text);
    const l1 = byReq(1), l2 = byReq(2);
    expect(l1.pathname).toBe(`/safe/${vault}/cancel`);
    expect(mails[0].body.html).toContain("Cancel this withdrawal");
    // the webhook carries the same link
    expect(hooks.map((h) => h.body.cancelUrl).sort()).toEqual([l1.toString(), l2.toString()].sort());
    const tok1 = l1.searchParams.get("token")!, tok2 = l2.searchParams.get("token")!;
    // only the hash is stored
    const stored = await db.query("SELECT cancel_token_hash FROM vault_requests WHERE vault=$1", [vault]);
    expect(JSON.stringify(stored.rows)).not.toContain(tok1);

    // wrong token, and a token used on the wrong request, both fail
    await expect(safe.cancelWithToken(vault, 1, "A".repeat(43))).rejects.toMatchObject({ code: "LINK_INVALID", status: 403 });
    await expect(safe.cancelWithToken(vault, 1, "short")).rejects.toMatchObject({ code: "LINK_INVALID" });
    await expect(safe.cancelWithToken(vault, 2, tok1)).rejects.toMatchObject({ code: "LINK_INVALID" });
    await expect(safe.cancelInfo(vault, 2, tok1)).rejects.toMatchObject({ code: "LINK_INVALID" });

    const info = await safe.cancelInfo(vault, 1, tok1);
    expect(info).toMatchObject({ requestId: 1, amount: "1000000", status: "pending", asset: USDG });
    const r = await safe.cancelWithToken(vault, 1, tok1);
    expect(r).toEqual({ status: "cancelled", already: false, cancelledViaLink: true });
    // single use, idempotent
    expect(await safe.cancelWithToken(vault, 1, tok1)).toMatchObject({ status: "cancelled", already: true });
    const v = await safe.getVault(vault);
    expect(v.requests.find((x) => x.request_id === 1)).toMatchObject({ status: "cancelled", cancelledViaLink: true });
    expect(v.requests.find((x) => x.request_id === 2)!.status).toBe("pending");
    const evs = await safe.vaultEvents(vault);
    expect(evs.find((e) => e.kind === "WithdrawalCancelled")!.data).toEqual({ requestId: 1, via: "alert_link" });

    // a request the owner executed or cancelled reports already-handled
    await act("cancel", "cancel_withdrawal", { requestId: 2 });
    expect(await safe.cancelWithToken(vault, 2, tok2)).toMatchObject({ status: "cancelled", already: true, cancelledViaLink: false });
    expect((await verifyChain(db)).ok).toBe(true);
  });

  it("renders reminders with the link and amounts in human units", () => {
    const m = render("0x" + "ab".repeat(20), "WithdrawalRequested", { requestId: 3, asset: USDG, amount: "1234500000", to: "0x" + "cd".repeat(20), unlockAt: 1_800_000_000 }, null, "t".repeat(43));
    expect(m.title).toBe("Withdrawal requested: 1,234.5 USDG");
    expect(m.cancelUrl).toBe(`https://app.test/safe/0x${"ab".repeat(20)}/cancel?req=3&token=${"t".repeat(43)}`);
  });
});

describe("spending limits", { timeout: 60000 }, () => {
  it("within-limit requests get the fast delay, over-limit the full delay, over a rolling 24h window", async () => {
    const { vault, act, request } = await makeSafe(24 * 3600);
    // no limit: full delay
    let r = await request("1000000");
    expect(r.fast).toBe(false);
    await act("cancel", "cancel_withdrawal", { requestId: r.requestId });

    // raising a limit (from none) is a proposal with the 48h wait
    const p = await act("set_limit", "set_limit", { asset: USDG, limit: "100000000" });
    expect(p.applied).toBe(false);
    expect(p.effectiveAt - now()).toBeGreaterThanOrEqual(48 * 3600 - 2);
    await expect(act("apply_limit", "apply_limit", { asset: USDG })).rejects.toMatchObject({ code: "TooEarly" });
    expect((await safe.vaultEvents(vault)).some((e) => e.kind === "LimitIncreaseProposed")).toBe(true);
    let lim = (await safe.getVault(vault)).limits.find((l) => l.asset === USDG)!;
    expect(lim).toMatchObject({ limit: null, pending: { limit: "100000000" } });
    // still no fast path while pending
    r = await request("1000000");
    expect(r.fast).toBe(false);
    await act("cancel", "cancel_withdrawal", { requestId: r.requestId });

    await db.query("UPDATE vault_limits SET pending_limit_at=$3 WHERE vault=$1 AND asset=$2", [vault, USDG, now() - 1]); // the wait passed
    await act("apply_limit", "apply_limit", { asset: USDG });
    lim = (await safe.getVault(vault)).limits.find((l) => l.asset === USDG)!;
    expect(lim).toMatchObject({ limit: "100000000", pending: null });

    const a = await request("60000000"); // 60 of 100
    expect(a.fast).toBe(true);
    expect(a.unlockAt - now()).toBeLessThanOrEqual(30 * 60);
    expect(a.unlockAt - now()).toBeGreaterThanOrEqual(30 * 60 - 2);
    const b = await request("50000000"); // 60 + 50 > 100
    expect(b.fast).toBe(false);
    expect(b.unlockAt - now()).toBeGreaterThanOrEqual(24 * 3600 - 2);
    const c = await request("40000000"); // 60 + 50 + 40 > 100: the over-limit request still counts
    expect(c.fast).toBe(false);
    await act("cancel", "cancel_withdrawal", { requestId: b.requestId });
    await act("cancel", "cancel_withdrawal", { requestId: c.requestId });
    const d = await request("40000000"); // cancelled ones do not count: 60 + 40 = 100
    expect(d.fast).toBe(true);
    expect((await safe.getVault(vault)).limits.find((l) => l.asset === USDG)!.used24h).toBe("100000000");
    const e = await request("1");
    expect(e.fast).toBe(false);
    await act("cancel", "cancel_withdrawal", { requestId: e.requestId });

    // rolling window: once the 60 is older than 24h it no longer counts
    await db.query("UPDATE vault_requests SET requested_at=$3 WHERE vault=$1 AND request_id=$2", [vault, a.requestId, now() - 24 * 3600 - 1]);
    expect((await safe.getVault(vault)).limits.find((l) => l.asset === USDG)!.used24h).toBe("40000000");
    const f = await request("60000000");
    expect(f.fast).toBe(true);
    // limits are per asset
    expect((await safe.getVault(vault)).limits.find((l) => l.asset === WETH)).toBeUndefined();

    // lowering is instant and drops a pending increase
    await act("set_limit", "set_limit", { asset: USDG, limit: "500000000" });
    const low = await act("set_limit", "set_limit", { asset: USDG, limit: "10000000" });
    expect(low.applied).toBe(true);
    lim = (await safe.getVault(vault)).limits.find((l) => l.asset === USDG)!;
    expect(lim).toMatchObject({ limit: "10000000", pending: null });
    // a thief with the owner key cannot raise it on the spot
    const raise = await act("set_limit", "set_limit", { asset: USDG, limit: "900000000" });
    expect(raise.applied).toBe(false);
    await act("cancel_limit", "cancel_limit", { asset: USDG });
    expect((await safe.getVault(vault)).limits.find((l) => l.asset === USDG)!.pending).toBeNull();
    // 0 removes the limit (instant)
    await act("set_limit", "set_limit", { asset: USDG, limit: "0" });
    expect((await safe.getVault(vault)).limits.find((l) => l.asset === USDG)!.limit).toBeNull();
    await expect(act("set_limit", "set_limit", { asset: USDG, limit: "1.5" })).rejects.toMatchObject({ code: "BAD_LIMIT" });
    // limit change needs the owner
    await expect(act("set_limit", "set_limit", { asset: USDG, limit: "1" }, { signer: privateKeyToAccount(generatePrivateKey()) })).rejects.toMatchObject({ code: "BAD_SIGNATURE" });
  });

  it("raising the fast delay is instant, lowering it waits, and the fast delay never exceeds the normal delay", async () => {
    const { vault, act } = await makeSafe(3600);
    let v = await safe.getVault(vault);
    expect(v.fastDelay).toBe(1800);
    await expect(act("set_fast_delay", "set_fast_delay", { fastDelay: 300 })).rejects.toMatchObject({ code: "BAD_DELAY" });
    expect((await act("set_fast_delay", "set_fast_delay", { fastDelay: 2 * 3600 })).applied).toBe(true);
    v = await safe.getVault(vault);
    expect(v.fastDelay).toBe(7200);
    expect(v.effectiveFastDelay).toBe(3600); // capped at the 1h normal delay
    const p = await act("set_fast_delay", "set_fast_delay", { fastDelay: 600 });
    expect(p.applied).toBe(false);
    expect(p.effectiveAt - now()).toBeGreaterThanOrEqual(48 * 3600 - 2);
    await expect(act("apply_fast_delay", "apply_fast_delay", {})).rejects.toMatchObject({ code: "TooEarly" });
    expect((await safe.vaultEvents(vault)).some((e) => e.kind === "FastDelayDecreaseProposed")).toBe(true);
    await db.query("UPDATE vaults SET pending_fast_delay_at=$2 WHERE id=$1", [vault, now() - 1]);
    await act("apply_fast_delay", "apply_fast_delay", {});
    v = await safe.getVault(vault);
    expect(v.fastDelay).toBe(600);
    expect(v.pendingFastDelay).toBeNull();
    await act("set_fast_delay", "set_fast_delay", { fastDelay: 900 });
    await act("set_fast_delay", "set_fast_delay", { fastDelay: 600 });
    await act("cancel_fast_delay", "cancel_fast_delay", {});
    expect((await safe.getVault(vault)).pendingFastDelay).toBeNull();
  });
});
