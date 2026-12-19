import pg from "pg";
import { SAFE_V2 } from "./migrations/safe_v2";
import { CASH_V2 } from "./migrations/cash_v2";
import { MARKET_V1 } from "./migrations/market_v1";
pg.types.setTypeParser(20, (v) => Number(v)); // int8 counters
export const db = new pg.Pool({
  connectionString: process.env.DATABASE_URL ?? "postgres://cairn:cairn@localhost:5432/cairn",
  max: 10,
  ssl: process.env.DATABASE_SSL === "1" ? { rejectUnauthorized: false } : undefined,
});
export type Q = Pick<pg.PoolClient, "query">;

export async function tx<T>(fn: (c: pg.PoolClient) => Promise<T>): Promise<T> {
  const c = await db.connect();
  try {
    await c.query("BEGIN");
    const r = await fn(c);
    await c.query("COMMIT");
    return r;
  } catch (e) {
    await c.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}

const MIGRATIONS: string[] = [
  `CREATE TABLE IF NOT EXISTS schema_migrations (id int PRIMARY KEY, at timestamptz DEFAULT now());`,
  `CREATE TABLE ledger_events (
     id bigserial PRIMARY KEY, kind text NOT NULL, data jsonb NOT NULL,
     prev_hash text NOT NULL, hash text NOT NULL UNIQUE, created_at timestamptz NOT NULL DEFAULT now());
   CREATE TABLE claimed_txs (tx_hash text PRIMARY KEY, purpose text NOT NULL, created_at timestamptz DEFAULT now());
   CREATE TABLE deposits (
     denom_id int NOT NULL, leaf_index int NOT NULL, commitment text NOT NULL, tx_hash text NOT NULL,
     created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (denom_id, leaf_index), UNIQUE (denom_id, commitment));
   CREATE TABLE spent_nullifiers (
     nullifier_hash text PRIMARY KEY, denom_id int NOT NULL, recipient text NOT NULL, mode text NOT NULL,
     fee numeric(78,0) NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
   CREATE TABLE announcements (
     id bigserial PRIMARY KEY, stealth_address text NOT NULL, ephemeral_pub_key text NOT NULL, view_tag int NOT NULL,
     denom_id int NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
   CREATE TABLE stealth_credits (
     id bigserial PRIMARY KEY, stealth_address text NOT NULL, asset text NOT NULL, amount numeric(78,0) NOT NULL,
     claimed boolean NOT NULL DEFAULT false, claim_to text, payout_id bigint, created_at timestamptz NOT NULL DEFAULT now());
   CREATE INDEX ON stealth_credits (stealth_address);
   CREATE TABLE payouts (
     id bigserial PRIMARY KEY, kind text NOT NULL, asset text NOT NULL, amount numeric(78,0) NOT NULL, to_address text NOT NULL,
     status text NOT NULL, tx_hash text, ref text, last_error text, attempts int NOT NULL DEFAULT 0,
     created_at timestamptz NOT NULL DEFAULT now(), paid_at timestamptz);
   CREATE TABLE vaults (
     id text PRIMARY KEY, owner text NOT NULL, delay int NOT NULL, state text NOT NULL DEFAULT 'normal',
     recovery_root text NOT NULL, recovery_epoch int NOT NULL DEFAULT 0, action_nonce int NOT NULL DEFAULT 0,
     owner_nonce int NOT NULL DEFAULT 0, pending_delay int, pending_delay_at bigint, pending_owner text, pending_owner_at bigint,
     sweep_recipient text, created_at timestamptz NOT NULL DEFAULT now());
   CREATE INDEX ON vaults (owner);
   CREATE TABLE vault_balances (vault text NOT NULL, asset text NOT NULL, amount numeric(78,0) NOT NULL, PRIMARY KEY (vault, asset));
   CREATE TABLE vault_requests (
     vault text NOT NULL, request_id int NOT NULL, asset text NOT NULL, amount numeric(78,0) NOT NULL, to_address text NOT NULL,
     requested_at bigint NOT NULL, unlock_at bigint NOT NULL, expires_at bigint NOT NULL, status text NOT NULL,
     reminded int NOT NULL DEFAULT 0, PRIMARY KEY (vault, request_id));
   CREATE TABLE vault_events (id bigserial PRIMARY KEY, vault text NOT NULL, kind text NOT NULL, data jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
   CREATE INDEX ON vault_events (vault);
   CREATE TABLE used_leaves (vault text NOT NULL, epoch int NOT NULL, leaf int NOT NULL, PRIMARY KEY (vault, epoch, leaf));
   CREATE TABLE alert_subs (id bigserial PRIMARY KEY, vault text NOT NULL, webhook_url text NOT NULL, secret text NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
   CREATE TABLE alert_deliveries (
     id bigserial PRIMARY KEY, sub_id bigint NOT NULL, event_id bigint NOT NULL, status text NOT NULL, attempts int NOT NULL DEFAULT 0,
     next_at timestamptz NOT NULL DEFAULT now(), last_error text, sent_at timestamptz);`,
];

/** Named migrations (feature modules). Each entry runs once, in order, keyed by its unique name. */
const NAMED: { name: string; sql: string }[] = [...SAFE_V2, ...CASH_V2, ...MARKET_V1];

export async function migrate() {
  await db.query(MIGRATIONS[0]);
  await db.query("CREATE TABLE IF NOT EXISTS schema_migrations_named (name text PRIMARY KEY, at timestamptz DEFAULT now())");
  const { rows } = await db.query("SELECT id FROM schema_migrations");
  const done = new Set(rows.map((r) => r.id));
  for (let i = 1; i < MIGRATIONS.length; i++) {
    if (done.has(i)) continue;
    await tx(async (c) => {
      await c.query(MIGRATIONS[i]);
      await c.query("INSERT INTO schema_migrations (id) VALUES ($1)", [i]);
    });
  }
  const named = new Set((await db.query("SELECT name FROM schema_migrations_named")).rows.map((r) => r.name));
  for (const m of NAMED) {
    if (named.has(m.name)) continue;
    await tx(async (c) => { await c.query(m.sql); await c.query("INSERT INTO schema_migrations_named (name) VALUES ($1)", [m.name]); });
  }
}
