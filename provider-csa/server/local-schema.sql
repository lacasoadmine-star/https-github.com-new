-- Additive extension. Existing canonical users/wallets and official CSA tables stay authoritative.
BEGIN;
SELECT pg_advisory_xact_lock(hashtextextended('sw_local_schema_v1',0));
CREATE SCHEMA IF NOT EXISTS sw_local;
CREATE TABLE IF NOT EXISTS sw_local.requests(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id text NOT NULL REFERENCES sw_rebuild.users(id),
 idempotency_key text NOT NULL CHECK(length(idempotency_key) BETWEEN 8 AND 128),
 operation text NOT NULL CHECK(operation IN('SPIN','BATCH','WITHDRAWAL')),
 fingerprint text NOT NULL CHECK(length(fingerprint)=64),
 response jsonb,
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(user_id,idempotency_key)
);
CREATE TABLE IF NOT EXISTS sw_local.rounds(
 id uuid PRIMARY KEY,
 sequence bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
 request_id uuid NOT NULL REFERENCES sw_local.requests(id),
 user_id text NOT NULL REFERENCES sw_rebuild.users(id),
 ordinal integer NOT NULL CHECK(ordinal>=0),
 currency text NOT NULL CHECK(currency='ETB'),
 source_type text NOT NULL DEFAULT 'LOCAL_ATOMIC' CHECK(source_type='LOCAL_ATOMIC'),
 policy_version text NOT NULL CHECK(policy_version='binary-4-96-24-gross-v1'),
 bet_amount bigint NOT NULL CHECK(bet_amount BETWEEN 100 AND 9007199254740991),
 win_amount bigint NOT NULL CHECK(win_amount>=0 AND win_amount<=9007199254740991),
 outcome text NOT NULL CHECK(outcome IN('WIN','LOSS')),
 status text NOT NULL DEFAULT 'COMPLETED' CHECK(status='COMPLETED'),
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(request_id,ordinal),
 CHECK((outcome='WIN' AND win_amount=bet_amount*24) OR(outcome='LOSS' AND win_amount=0))
);
ALTER TABLE sw_local.rounds ADD COLUMN IF NOT EXISTS sequence bigint GENERATED ALWAYS AS IDENTITY;
CREATE UNIQUE INDEX IF NOT EXISTS local_rounds_sequence ON sw_local.rounds(sequence);
CREATE TABLE IF NOT EXISTS sw_local.ledger_entries(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 idempotency_key text NOT NULL UNIQUE,
 transaction_id text NOT NULL UNIQUE REFERENCES sw_rebuild.transfers(id),
 round_id uuid REFERENCES sw_local.rounds(id),
 user_id text NOT NULL REFERENCES sw_rebuild.users(id),
 entry_type text NOT NULL CHECK(entry_type IN('DEBIT','CREDIT','WITHDRAWAL','ROLLBACK','SETTLEMENT')),
 source_type text NOT NULL CHECK(source_type IN('LOCAL_ATOMIC','WITHDRAWAL_ENGINE')),
 currency text NOT NULL CHECK(currency='ETB'),
 amount bigint NOT NULL CHECK(amount BETWEEN 1 AND 9007199254740991),
 balance_before bigint NOT NULL CHECK(balance_before BETWEEN 0 AND 9007199254740991),
 balance_after bigint NOT NULL CHECK(balance_after BETWEEN 0 AND 9007199254740991),
 status text NOT NULL DEFAULT 'COMPLETED' CHECK(status='COMPLETED'),
 metadata jsonb NOT NULL DEFAULT '{}' CHECK(jsonb_typeof(metadata)='object'),
 created_at timestamptz NOT NULL DEFAULT now(),
 CHECK((source_type='LOCAL_ATOMIC' AND round_id IS NOT NULL AND entry_type IN('DEBIT','CREDIT')) OR(source_type='WITHDRAWAL_ENGINE' AND round_id IS NULL AND entry_type IN('WITHDRAWAL','ROLLBACK','SETTLEMENT'))),
 CHECK((entry_type IN('DEBIT','WITHDRAWAL') AND balance_after=balance_before-amount) OR(entry_type IN('CREDIT','ROLLBACK') AND balance_after=balance_before+amount) OR(entry_type='SETTLEMENT' AND balance_after=balance_before))
);
CREATE TABLE IF NOT EXISTS sw_local.withdrawals(
 id uuid PRIMARY KEY,
 request_id uuid NOT NULL UNIQUE REFERENCES sw_local.requests(id),
 user_id text NOT NULL REFERENCES sw_rebuild.users(id),
 agent_id text NOT NULL REFERENCES sw_rebuild.users(id),
 currency text NOT NULL CHECK(currency='ETB'),
 amount bigint NOT NULL CHECK(amount BETWEEN 20000 AND 100000000),
 status text NOT NULL CHECK(status IN('PENDING','SETTLED','CANCELLED')),
 ledger_entry_id uuid NOT NULL REFERENCES sw_local.ledger_entries(id),
 closing_ledger_entry_id uuid UNIQUE REFERENCES sw_local.ledger_entries(id),
 code_hash text NOT NULL CHECK(length(code_hash)=64),
 expires_at timestamptz NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 closed_at timestamptz,
 CHECK((status='PENDING' AND closed_at IS NULL AND closing_ledger_entry_id IS NULL) OR(status IN('SETTLED','CANCELLED') AND closed_at IS NOT NULL AND closing_ledger_entry_id IS NOT NULL))
);
CREATE TABLE IF NOT EXISTS sw_local.player_policies(
 user_id text PRIMARY KEY REFERENCES sw_rebuild.users(id),
 policy_version text NOT NULL CHECK(policy_version='binary-4-96-24-gross-v1'),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS local_rounds_created ON sw_local.rounds(created_at,user_id);
CREATE INDEX IF NOT EXISTS local_ledger_user_created ON sw_local.ledger_entries(user_id,created_at);
CREATE INDEX IF NOT EXISTS local_withdrawal_agent ON sw_local.withdrawals(agent_id,status,created_at);
CREATE OR REPLACE FUNCTION sw_local.prevent_ledger_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'LOCAL_LEDGER_IS_IMMUTABLE'; END $$;
DROP TRIGGER IF EXISTS immutable_local_ledger ON sw_local.ledger_entries;
CREATE TRIGGER immutable_local_ledger BEFORE UPDATE OR DELETE OR TRUNCATE ON sw_local.ledger_entries FOR EACH STATEMENT EXECUTE FUNCTION sw_local.prevent_ledger_mutation();
DROP TRIGGER IF EXISTS immutable_local_rounds ON sw_local.rounds;
CREATE TRIGGER immutable_local_rounds BEFORE UPDATE OR DELETE OR TRUNCATE ON sw_local.rounds FOR EACH STATEMENT EXECUTE FUNCTION sw_local.prevent_ledger_mutation();
CREATE OR REPLACE FUNCTION sw_local.prevent_closed_withdrawal_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' OR OLD.status<>'PENDING' THEN RAISE EXCEPTION 'CLOSED_WITHDRAWAL_IS_IMMUTABLE';END IF;
 IF NEW.id<>OLD.id OR NEW.user_id<>OLD.user_id OR NEW.agent_id<>OLD.agent_id OR NEW.amount<>OLD.amount
 OR NEW.currency<>OLD.currency OR NEW.ledger_entry_id<>OLD.ledger_entry_id OR NEW.request_id<>OLD.request_id
 OR NEW.code_hash<>OLD.code_hash OR NEW.expires_at<>OLD.expires_at OR NEW.created_at<>OLD.created_at
 THEN RAISE EXCEPTION 'WITHDRAWAL_IDENTITY_IS_IMMUTABLE';END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS immutable_withdrawal_identity ON sw_local.withdrawals;
CREATE TRIGGER immutable_withdrawal_identity BEFORE UPDATE OR DELETE ON sw_local.withdrawals FOR EACH ROW EXECUTE FUNCTION sw_local.prevent_closed_withdrawal_change();
-- Existing sw_rebuild.wallets('escrow') owns all withdrawal reservations.
-- Never create a replacement wallet or mint an opening balance here.
COMMIT;
