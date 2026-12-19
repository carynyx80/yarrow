import Fastify from "fastify";
import cors from "@fastify/cors";
import rateLimit from "@fastify/rate-limit";
import fstatic from "@fastify/static";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { timingSafeEqual, createHash } from "node:crypto";
import { db, migrate } from "./db";
import { ApiError, isHash, lc } from "./util";
import { client, prices, companyBalances, CHAIN_ID, rpcUrls } from "./chain";
import * as pool from "./pool";
import * as safe from "./safe";
import * as stealth from "./stealth";
import { listPayouts, confirmPayout, startPayoutLoop, autoPayout } from "./payouts";
import { startWatcher, watcherStats, channelsAvailable } from "./alerts";
import { verifyChain } from "./ledger";
import { register as registerSafeV2 } from "./routes/safe_v2";
import { register as registerCashV2 } from "./routes/cash_v2";
import { register as registerMarket } from "./routes/market";
import { brand } from "../../../packages/shared/src/brand";
import { params, COMPANY_WALLET, LEGACY_COMPANY_WALLETS } from "../../../packages/shared/src/params";
import { assets, denominations, NATIVE } from "../../../packages/shared/src/tokens";
import { denylist } from "../../../packages/shared/src/denylist";

const VERSION = process.env.RAILWAY_GIT_COMMIT_SHA?.slice(0, 7) ?? "dev";
const app = Fastify({
  logger: { level: process.env.LOG_LEVEL ?? "info", serializers: { req: (r) => ({ method: r.method, url: r.url.split("?")[0], ipHash: createHash("sha256").update(r.ip).digest("hex").slice(0, 12) }) } },
  bodyLimit: 256 * 1024,
  trustProxy: true,
});
await app.register(cors, { origin: process.env.WEB_ORIGIN ? process.env.WEB_ORIGIN.split(",") : true });
await app.register(rateLimit, { global: false });

app.setErrorHandler((err, _req, reply) => {
  if (err instanceof ApiError) return reply.status(err.status).send({ error: err.code, message: err.message, ...err.extra });
  if ((err as { statusCode?: number }).statusCode === 429) return reply.status(429).send({ error: "RATE_LIMITED", message: "Too many requests. Try again shortly." });
  app.log.error(err);
  const msg = String((err as Error).message ?? "");
  if (/fetch failed|timeout|HTTP request failed/i.test(msg)) return reply.status(503).send({ error: "RPC_UNAVAILABLE", message: "The chain RPC did not respond. Try again." });
  return reply.status(500).send({ error: "INTERNAL", message: "Something went wrong on our side." });
});

const json = (v: unknown) => JSON.parse(JSON.stringify(v, (_k, x) => (typeof x === "bigint" ? x.toString() : x)));
const strict = { config: { rateLimit: { max: 10, timeWindow: "1 minute" } } };

// ---------- public config ----------
app.get("/v1/config", async () => json({
  brand: { name: brand.name }, stage: params.stage, mode: params.mode, chainId: CHAIN_ID, companyWallet: COMPANY_WALLET,
  autoPayout, params, setupFee: safe.setupFee().toString(), assets, denominations, denylist, explorer: brand.chain.explorer,
  zk: { wasm: "/zk/withdraw.wasm", zkey: "/zk/withdraw_final.zkey" },
}));

// ---------- private cash ----------
app.get("/v1/pool/denominations", async () => pool.denominationStats());
app.get<{ Params: { id: string }; Querystring: { from?: string; limit?: string } }>("/v1/pool/:id/leaves", async (r) =>
  ({ leaves: pool.leaves(Number(r.params.id), Number(r.query.from ?? 0), Number(r.query.limit ?? 5000)) }));
app.get<{ Params: { id: string; idx: string } }>("/v1/pool/:id/path/:idx", async (r) => pool.path(Number(r.params.id), Number(r.params.idx)));
app.get<{ Params: { hash: string } }>("/v1/pool/nullifier/:hash", async (r) => {
  if (!isHash(r.params.hash)) throw new ApiError(400, "BAD_INPUT", "Malformed hash.");
  const s = await db.query("SELECT 1 FROM spent_nullifiers WHERE nullifier_hash=$1", [lc(r.params.hash)]);
  return { spent: !!s.rowCount };
});
app.post("/v1/pool/deposit", strict, async (r) => pool.deposit(r.body as never));
app.post("/v1/relay/withdraw", strict, async (r) => pool.withdraw(r.body as never));
app.get<{ Params: { hash: string } }>("/v1/relay/jobs/:hash", async (r) => pool.jobStatus(r.params.hash));
app.get("/v1/relay/status", async () => ({ relayer: COMPANY_WALLET, acceptingJobs: true, autoPayout,
  minimumFees: denominations.map((d) => ({ denomId: d.id, fee: pool.minimumFee(d.amount).toString() })) }));
app.get<{ Querystring: { fromId?: string; limit?: string } }>("/v1/announcements", async (r) =>
  ({ announcements: await stealth.announcements(Number(r.query.fromId ?? 0), Number(r.query.limit ?? 500)) }));
app.get<{ Params: { addr: string } }>("/v1/stealth/:addr/credits", async (r) => ({ credits: await stealth.credits(r.params.addr) }));
app.post("/v1/stealth/claim", strict, async (r) => stealth.claim(r.body as never));

// ---------- safe ----------
app.get<{ Params: { owner: string } }>("/v1/safes/:owner", async (r) => ({ vaults: await safe.vaultsOf(r.params.owner) }));
app.get<{ Params: { v: string } }>("/v1/safe/:v", async (r) => safe.getVault(r.params.v));
app.get<{ Params: { v: string }; Querystring: { from?: string; limit?: string } }>("/v1/safe/:v/events", async (r) =>
  ({ events: await safe.vaultEvents(r.params.v, Number(r.query.from ?? 0), Number(r.query.limit ?? 100)) }));
app.get<{ Querystring: { owner: string; salt: string } }>("/v1/safe-predict", async (r) => ({ vault: safe.predictVault(r.query.owner, r.query.salt) }));
app.post("/v1/safe/create", strict, async (r) => safe.create(r.body as never));
app.post("/v1/safe/deposit", strict, async (r) => safe.depositToVault(r.body as never));
app.post<{ Params: { kind: string } }>("/v1/safe/action/:kind", strict, async (r) => safe.ownerAction(r.params.kind, r.body as never));
app.post<{ Params: { kind: string } }>("/v1/safe/recovery/:kind", { config: { rateLimit: { max: 3, timeWindow: "1 hour", keyGenerator: (r) => String((r.body as { vault?: string })?.vault ?? r.ip) } } }, async (r) => {
  const k = r.params.kind;
  if (k !== "sweep" && k !== "rotate" && k !== "unfreeze") throw new ApiError(404, "NOT_FOUND", "Unknown recovery action.");
  return safe.recoveryAction(k, r.body as never);
});

// ---------- prices, proof, stats ----------
app.get("/v1/prices", async () => ({ prices: await prices() }));

async function liabilities() {
  const L: Record<string, bigint> = {};
  const add = (a: string, v: bigint) => { L[lc(a)] = (L[lc(a)] ?? 0n) + v; };
  const dep = await db.query("SELECT denom_id, count(*)::int AS n FROM deposits GROUP BY denom_id");
  const sp = await db.query("SELECT denom_id, count(*)::int AS n FROM spent_nullifiers GROUP BY denom_id");
  const spent = new Map(sp.rows.map((r) => [r.denom_id, r.n]));
  for (const r of dep.rows) {
    const d = denominations.find((x) => x.id === r.denom_id)!;
    add(assets.find((a) => a.symbol === d.symbol)!.address, BigInt(r.n - (spent.get(r.denom_id) ?? 0)) * d.amount);
  }
  for (const r of (await db.query("SELECT asset, sum(amount)::text AS s FROM vault_balances GROUP BY asset")).rows) add(r.asset, BigInt(r.s));
  for (const r of (await db.query("SELECT asset, sum(amount)::text AS s FROM stealth_credits WHERE NOT claimed GROUP BY asset")).rows) add(r.asset, BigInt(r.s));
  for (const r of (await db.query("SELECT asset, sum(amount)::text AS s FROM payouts WHERE status <> 'paid' GROUP BY asset")).rows) add(r.asset, BigInt(r.s));
  return L;
}

app.get("/v1/proof", async () => {
  const [bal, L, chain, denoms, fees, payouts] = await Promise.all([
    companyBalances().catch(() => null), liabilities(), verifyChain(db), pool.denominationStats(),
    db.query("SELECT d.denom_id, sum(s.fee)::text AS fees FROM spent_nullifiers s JOIN (SELECT DISTINCT denom_id FROM deposits) d ON d.denom_id=s.denom_id GROUP BY d.denom_id"),
    db.query("SELECT status, count(*)::int AS n FROM payouts GROUP BY status"),
  ]);
  const reserves = assets.map((a) => {
    const held = bal ? BigInt(bal[lc(a.address)] ?? "0") : null;
    const owed = L[lc(a.address)] ?? 0n;
    return { symbol: a.symbol, address: a.address, decimals: a.decimals, held: held?.toString() ?? null, owed: owed.toString(), covered: held === null ? null : held >= owed };
  });
  return json({
    companyWallet: COMPANY_WALLET, legacyWallets: LEGACY_COMPANY_WALLETS, explorer: brand.chain.explorer, mode: params.mode, autoPayout,
    ledger: chain, reserves, solvent: reserves.every((r) => r.covered !== false),
    pool: denoms, feesByDenomination: fees.rows, payouts: Object.fromEntries(payouts.rows.map((r) => [r.status, r.n])),
    zk: { verificationKey: "/zk/verification_key.json", ceremony: "operator-run, two contributions per phase plus a public beacon (see Docs → Security)" },
    audit: brand.audit.reportUrl || null,
  });
});

app.get("/v1/stats", async () => {
  const [d, w, v, s] = await Promise.all([
    db.query("SELECT count(*)::int AS n FROM deposits"), db.query("SELECT count(*)::int AS n FROM spent_nullifiers"),
    db.query("SELECT count(*)::int AS n FROM vaults"), db.query("SELECT count(*)::int AS n FROM vault_events WHERE kind='EmergencySweep'"),
  ]);
  return { shieldedDeposits: d.rows[0].n, shieldedWithdrawals: w.rows[0].n, safes: v.rows[0].n, emergencySweeps: s.rows[0].n };
});

// ---------- operator (payouts from the company wallet) ----------
const opToken = process.env.OPERATOR_TOKEN ?? "";
function operator(req: { headers: Record<string, unknown> }) {
  const h = String(req.headers.authorization ?? "").replace(/^Bearer /, "");
  if (!opToken || opToken.length < 24 || h.length !== opToken.length || !timingSafeEqual(Buffer.from(h), Buffer.from(opToken)))
    throw new ApiError(401, "UNAUTHORIZED", "Operator token required.");
}
// Full ledger backup: every table as JSON, in one consistent snapshot. Operator only.
app.get("/v1/operator/backup", { config: { rateLimit: { max: 4, timeWindow: "1 minute" } } }, async (r, reply) => {
  operator(r);
  const c = await db.connect();
  try {
    await c.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    const { rows: ts } = await c.query<{ t: string }>("SELECT table_name AS t FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY 1");
    const tables: Record<string, unknown[]> = {};
    for (const { t } of ts) tables[t] = (await c.query(`SELECT * FROM "${t.replace(/"/g, "")}"`)).rows;
    await c.query("COMMIT");
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    reply.header("content-disposition", `attachment; filename="yarrow-backup-${stamp}.json"`);
    reply.header("cache-control", "no-store");
    return { format: "yarrow-backup/v1", createdAt: new Date().toISOString(), version: process.env.RAILWAY_GIT_COMMIT_SHA?.slice(0, 7) ?? null, tables };
  } catch (e) { await c.query("ROLLBACK").catch(() => {}); throw e; } finally { c.release(); }
});
app.get<{ Querystring: { status?: string } }>("/v1/operator/payouts", { config: { rateLimit: { max: 30, timeWindow: "1 minute" } } }, async (r) => { operator(r); return { payouts: await listPayouts(r.query.status) }; });
app.post<{ Params: { id: string } }>("/v1/operator/payouts/:id/confirm", { config: { rateLimit: { max: 30, timeWindow: "1 minute" } } }, async (r) => {
  operator(r);
  const txHash = String((r.body as { txHash?: string })?.txHash ?? "");
  if (!isHash(txHash)) throw new ApiError(400, "BAD_TX", "Transaction hash is malformed.");
  return confirmPayout(Number(r.params.id), txHash);
});

// ---------- health ----------
app.get("/healthz", async (_req, reply) => {
  let dbOk = true, block: bigint | null = null, lag: number | null = null, gas: bigint | null = null;
  try { await db.query("SELECT 1"); } catch { dbOk = false; }
  try {
    const b = await client.getBlock();
    block = b.number; lag = Math.floor(Date.now() / 1000) - Number(b.timestamp);
    gas = await client.getBalance({ address: COMPANY_WALLET });
  } catch { /* reported below */ }
  const w = dbOk ? await watcherStats() : null;
  const L = dbOk ? await liabilities() : {};
  const bal = await companyBalances().catch(() => null);
  const solvent = bal ? Object.entries(L).every(([a, v]) => BigInt(bal[a] ?? "0") >= v) : null;
  const ok = dbOk && block !== null && solvent !== false;
  return reply.status(ok ? 200 : 503).send(json({
    ok, db: dbOk, rpc: { endpoints: rpcUrls.length, block, lagSeconds: lag },
    payouts: { wallet: COMPANY_WALLET, auto: autoPayout, ethBalance: gas, lowGas: gas !== null && gas < 10n ** 15n },
    watcher: w, alertChannels: channelsAvailable(),
    invariants: { reservesCoverLedger: solvent }, version: VERSION,
  }));
});

await registerSafeV2(app);
await registerCashV2(app);
await registerMarket(app, operator);

// ---------- web app ----------
const webDist = process.env.WEB_DIST ?? fileURLToPath(new URL("../../web/dist", import.meta.url));
if (existsSync(webDist)) {
  await app.register(fstatic, {
    root: webDist, wildcard: false,
    setHeaders: (res, p) => { if (/\/(assets|zk)\//.test(p)) { const r = res as unknown as { header?: (k: string, v: string) => void; setHeader?: (k: string, v: string) => void }; (r.header ?? r.setHeader)!.call(r, "cache-control", "public, max-age=31536000, immutable"); } },
  });
  const stage = params.stage;
  app.setNotFoundHandler((req, reply) => {
    if (req.url.startsWith("/v1/") || req.method !== "GET") return reply.status(404).send({ error: "NOT_FOUND", message: "Not found." });
    if (stage < 3 && /^\/(stake|token)(\/|$)/.test(req.url)) return reply.status(404).type("text/html").sendFile("index.html");
    return reply.type("text/html").sendFile("index.html");
  });
}
// The bare domain sends everyone to www over HTTPS, so passkeys, sessions and
// wallet sign-ins always live on one origin.
app.addHook("onRequest", async (req, reply) => {
  const host = (req.headers.host ?? "").toLowerCase().split(":")[0];
  if (host === "yarrow.ink") return reply.redirect(`https://www.yarrow.ink${req.url}`, 301);
});
app.addHook("onSend", async (_req, reply, payload) => {
  reply.header("x-content-type-options", "nosniff");
  reply.header("referrer-policy", "no-referrer");
  reply.header("strict-transport-security", "max-age=31536000; includeSubDomains");
  reply.header("permissions-policy", "camera=(self), microphone=(), geolocation=()");
  reply.header("content-security-policy",
    "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self' https://rpc.mainnet.chain.robinhood.com; worker-src 'self' blob:; frame-ancestors 'self'; base-uri 'none'; form-action 'self'");
  return payload;
});

await migrate();
await pool.loadTrees();
startWatcher();
startPayoutLoop();
await app.listen({ port: Number(process.env.PORT ?? 8080), host: "0.0.0.0" });
