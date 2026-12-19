// Named migrations for Safe features (guardian alerts, spending limits). Append entries; never edit or reorder one that has shipped.
export const SAFE_V2: { name: string; sql: string }[] = [
  {
    // Guardian channels on the existing subscription table. Old rows are webhooks; their target is the URL.
    name: "safe_v2_001_channels",
    sql: `ALTER TABLE alert_subs ADD COLUMN channel text NOT NULL DEFAULT 'webhook';
          ALTER TABLE alert_subs ADD COLUMN target text;
          ALTER TABLE alert_subs ADD COLUMN push_p256dh text;
          ALTER TABLE alert_subs ADD COLUMN push_auth text;
          ALTER TABLE alert_subs ADD COLUMN removed_at timestamptz;
          ALTER TABLE alert_subs ALTER COLUMN webhook_url DROP NOT NULL;
          ALTER TABLE alert_subs ALTER COLUMN secret DROP NOT NULL;
          UPDATE alert_subs SET target = webhook_url WHERE target IS NULL;
          ALTER TABLE alert_subs ALTER COLUMN target SET NOT NULL;
          CREATE INDEX ON alert_subs (vault);
          CREATE INDEX ON alert_deliveries (status, next_at);`,
  },
  {
    // One-tap cancel: only the sha256 of the token is stored, plus the salt it was derived with.
    // fast: whether the request used the spending-limit fast delay.
    name: "safe_v2_002_cancel_tokens",
    sql: `ALTER TABLE vault_requests ADD COLUMN cancel_token_hash text;
          ALTER TABLE vault_requests ADD COLUMN cancel_salt text;
          ALTER TABLE vault_requests ADD COLUMN cancel_used_at bigint;
          ALTER TABLE vault_requests ADD COLUMN fast boolean NOT NULL DEFAULT false;
          CREATE INDEX ON vault_requests (vault, asset, requested_at);`,
  },
  {
    name: "safe_v2_003_limits",
    sql: `CREATE TABLE vault_limits (
            vault text NOT NULL, asset text NOT NULL, daily_limit numeric(78,0),
            pending_limit numeric(78,0), pending_limit_at bigint, PRIMARY KEY (vault, asset));
          ALTER TABLE vaults ADD COLUMN fast_delay int;
          ALTER TABLE vaults ADD COLUMN pending_fast_delay int;
          ALTER TABLE vaults ADD COLUMN pending_fast_delay_at bigint;`,
  },
];
