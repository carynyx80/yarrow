// Named migrations for the agent marketplace. Append entries; never edit or reorder one that has shipped.
export const MARKET_V1: { name: string; sql: string }[] = [
  {
    name: "market_v1_001_core",
    sql: `CREATE TABLE market_settings (key text PRIMARY KEY, value jsonb NOT NULL, updated_at timestamptz NOT NULL DEFAULT now());
          CREATE TABLE market_sessions (
            token_hash text PRIMARY KEY, address text NOT NULL, expires_at timestamptz NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
          CREATE TABLE market_used_nonces (nonce text PRIMARY KEY, created_at timestamptz NOT NULL DEFAULT now());
          CREATE TABLE market_agents (
            id text PRIMARY KEY, expert text NOT NULL, kind text NOT NULL, name text NOT NULL, tagline text NOT NULL,
            description text NOT NULL, price numeric(78,0) NOT NULL, billing text NOT NULL, config jsonb NOT NULL,
            status text NOT NULL DEFAULT 'live', delisted_reason text,
            created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());
          CREATE INDEX ON market_agents (expert);
          CREATE INDEX ON market_agents (status, created_at);
          CREATE TABLE market_orders (
            id text PRIMARY KEY, agent_id text NOT NULL REFERENCES market_agents(id), buyer text NOT NULL, expert text NOT NULL,
            amount numeric(78,0) NOT NULL, fee numeric(78,0) NOT NULL, splitter text, status text NOT NULL DEFAULT 'pending',
            tx_hash text UNIQUE, period_end timestamptz, created_at timestamptz NOT NULL DEFAULT now(), paid_at timestamptz);
          CREATE INDEX ON market_orders (buyer);
          CREATE INDEX ON market_orders (agent_id, status);
          CREATE TABLE market_installs (
            id bigserial PRIMARY KEY, agent_id text NOT NULL REFERENCES market_agents(id), vault text NOT NULL,
            owner text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), removed_at timestamptz);
          CREATE INDEX ON market_installs (vault) WHERE removed_at IS NULL;
          CREATE TABLE market_messages (
            id bigserial PRIMARY KEY, agent_id text NOT NULL, buyer text NOT NULL, role text NOT NULL, content text NOT NULL,
            created_at timestamptz NOT NULL DEFAULT now());
          CREATE INDEX ON market_messages (agent_id, buyer, id);`,
  },
];
