// Named migrations for Private Cash features (payment links, scheduled payouts). Append entries; never edit or reorder one that has shipped.
export const CASH_V2: { name: string; sql: string }[] = [
  {
    name: "cash_v2_001_payout_not_before",
    sql: `ALTER TABLE payouts ADD COLUMN IF NOT EXISTS not_before timestamptz;
          CREATE INDEX IF NOT EXISTS payouts_open_idx ON payouts (status, not_before);`,
  },
  {
    name: "cash_v2_002_pay_links",
    sql: `CREATE TABLE pay_links (
            id text PRIMARY KEY, owner text NOT NULL, meta text NOT NULL, label text, denom_id int,
            one_time boolean NOT NULL DEFAULT false, expires_at timestamptz, status text NOT NULL DEFAULT 'active',
            nonce text NOT NULL, pay_count int NOT NULL DEFAULT 0, last_paid_at timestamptz,
            created_at timestamptz NOT NULL DEFAULT now(), revoked_at timestamptz, UNIQUE (owner, nonce));
          CREATE INDEX pay_links_owner_idx ON pay_links (owner);`,
  },
];
