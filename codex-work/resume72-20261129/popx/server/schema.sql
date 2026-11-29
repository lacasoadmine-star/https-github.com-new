-- Source-only additive proposal. Nothing imports or executes this migration.
-- Existing users, wallets, transfers, ledger and revisions remain canonical.
CREATE SCHEMA IF NOT EXISTS sw_popx_native;

CREATE TABLE IF NOT EXISTS sw_popx_native.tickets (
  id uuid PRIMARY KEY,
  user_id text NOT NULL REFERENCES sw_rebuild.users(id),
  slot smallint NOT NULL CHECK (slot IN (1,2)),
  round_id uuid NOT NULL,
  round_sequence bigint NOT NULL CHECK (round_sequence >= 0),
  model_version text NOT NULL,
  model_sha256 text NOT NULL CHECK (model_sha256 ~ '^[a-f0-9]{64}$'),
  accepted_request_id uuid NOT NULL,
  reserve_wallet text NOT NULL REFERENCES sw_rebuild.wallets(id),
  stake_minor bigint NOT NULL CHECK (stake_minor > 0),
  liability_minor bigint NOT NULL CHECK (liability_minor >= stake_minor),
  auto_cashout_bps bigint CHECK (auto_cashout_bps >= 10000),
  status text NOT NULL CHECK (status IN ('queued','active','cashed_out','cancelled','lost')),
  version bigint NOT NULL CHECK (version >= 0),
  authority_version bigint NOT NULL CHECK (authority_version >= 0),
  expires_at bigint NOT NULL,
  public_state jsonb NOT NULL,
  internal_state jsonb NOT NULL,
  created_at bigint NOT NULL,
  settled_at bigint,
  UNIQUE (user_id,round_id,slot),
  UNIQUE (user_id,accepted_request_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS popx_one_unsettled_ticket_per_slot
  ON sw_popx_native.tickets(user_id,slot) WHERE status IN ('queued','active');
CREATE INDEX IF NOT EXISTS popx_active_ticket_recovery
  ON sw_popx_native.tickets(user_id,round_sequence,slot) WHERE status IN ('queued','active');

CREATE TABLE IF NOT EXISTS sw_popx_native.requests (
  user_id text NOT NULL REFERENCES sw_rebuild.users(id),
  request_id uuid NOT NULL,
  request_digest text NOT NULL CHECK (request_digest ~ '^[a-f0-9]{64}$'),
  command jsonb NOT NULL,
  terminal_response jsonb NOT NULL,
  created_at bigint NOT NULL,
  PRIMARY KEY (user_id,request_id)
);

CREATE TABLE IF NOT EXISTS sw_popx_native.owner_views (
  user_id text PRIMARY KEY REFERENCES sw_rebuild.users(id),
  account_scope text NOT NULL CHECK (account_scope ~ '^[a-f0-9]{64}$'),
  revision bigint NOT NULL CHECK (revision >= 1),
  fingerprint text NOT NULL CHECK (fingerprint ~ '^[a-f0-9]{64}$'),
  snapshot jsonb NOT NULL
);
