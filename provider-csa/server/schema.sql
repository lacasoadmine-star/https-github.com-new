-- FULL NEW-INSTALLATION SCHEMA. Existing production applies migration.sql and local-schema.sql only.
-- NEW INSTALLATIONS / DISPOSABLE TEST DATABASES ONLY.
-- Existing production already owns these tables. Its migration.sql never creates a second wallet.
BEGIN;
CREATE SCHEMA IF NOT EXISTS sw_rebuild;
CREATE TABLE IF NOT EXISTS sw_rebuild.users (
 id text PRIMARY KEY CHECK(length(id) BETWEEN 1 AND 256),
 role text NOT NULL CHECK(role IN('player','agent','owner','admin','cashier','system')),
 status text NOT NULL CHECK(status IN('active','blocked','disabled')),
 username text, email text, phone text, country text
);
CREATE TABLE IF NOT EXISTS sw_rebuild.wallets (
 id text PRIMARY KEY REFERENCES sw_rebuild.users(id),
 balance bigint NOT NULL DEFAULT 0 CHECK(balance BETWEEN 0 AND 9007199254740991)
);
CREATE TABLE IF NOT EXISTS sw_rebuild.sessions (
 token text PRIMARY KEY, user_id text NOT NULL REFERENCES sw_rebuild.users(id), expires bigint NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_user_expiry ON sw_rebuild.sessions(user_id,expires);
CREATE TABLE IF NOT EXISTS sw_rebuild.transfers (
 id text PRIMARY KEY,
 sender text NOT NULL REFERENCES sw_rebuild.wallets(id),
 recipient text NOT NULL REFERENCES sw_rebuild.wallets(id),
 amount bigint NOT NULL CHECK(amount BETWEEN 1 AND 9007199254740991),
 kind text NOT NULL, actor text NOT NULL REFERENCES sw_rebuild.users(id),
 CHECK(sender<>recipient)
);
CREATE TABLE IF NOT EXISTS sw_rebuild.ledger (
 transfer_id text NOT NULL REFERENCES sw_rebuild.transfers(id),
 wallet_id text NOT NULL REFERENCES sw_rebuild.wallets(id),
 delta bigint NOT NULL CHECK(delta<>0), PRIMARY KEY(transfer_id,wallet_id)
);
CREATE INDEX IF NOT EXISTS ledger_wallet ON sw_rebuild.ledger(wallet_id);
COMMIT;

BEGIN;
SELECT pg_advisory_xact_lock(hashtextextended('sw_csa_schema_v1', 0));
DO $$ BEGIN
 IF to_regclass('sw_rebuild.users') IS NULL OR to_regclass('sw_rebuild.wallets') IS NULL
 OR to_regclass('sw_rebuild.transfers') IS NULL OR to_regclass('sw_rebuild.ledger') IS NULL
 OR to_regclass('sw_rebuild.sessions') IS NULL THEN
  RAISE EXCEPTION 'CSA_CANONICAL_WALLET_REQUIRED';
 END IF;
END $$;
CREATE SCHEMA IF NOT EXISTS sw_csa;
CREATE TABLE IF NOT EXISTS sw_csa.players (
 account_id text NOT NULL,
 player_id text NOT NULL CHECK(length(player_id) BETWEEN 1 AND 64),
 currency text NOT NULL CHECK(currency='ETB'),
 user_id text NOT NULL REFERENCES sw_rebuild.users(id),
 enabled boolean NOT NULL DEFAULT true,
 email text NOT NULL,
 phone text NOT NULL,
 country text,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(account_id,player_id,currency),
 UNIQUE(account_id,user_id,currency)
);
CREATE TABLE IF NOT EXISTS sw_csa.transactions (
 account_id text NOT NULL,
 transaction_id text NOT NULL CHECK(length(transaction_id) BETWEEN 1 AND 256),
 player_id text NOT NULL,
 currency text NOT NULL CHECK(currency='ETB'),
 user_id text NOT NULL REFERENCES sw_rebuild.users(id),
 movement_type text NOT NULL CHECK(movement_type IN('debit','credit')),
 amount_minor bigint NOT NULL CHECK(amount_minor>=0),
 fingerprint text NOT NULL CHECK(length(fingerprint)=64),
 rollback boolean NOT NULL,
 reason text,
 round_id text,
 game_id text,
 result_status text NOT NULL CHECK(result_status IN('OK','INSUFFICIENT_FUNDS')),
 transfer_id text REFERENCES sw_rebuild.transfers(id),
 balance_after bigint NOT NULL CHECK(balance_after>=0),
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(account_id,transaction_id),
 FOREIGN KEY(account_id,player_id,currency) REFERENCES sw_csa.players(account_id,player_id,currency),
 CHECK((result_status='OK' AND amount_minor>0 AND transfer_id IS NOT NULL)
 OR (amount_minor=0 AND result_status='OK' AND transfer_id IS NULL)
 OR (result_status='INSUFFICIENT_FUNDS' AND movement_type='debit' AND transfer_id IS NULL))
);
CREATE INDEX IF NOT EXISTS csa_transactions_user_created ON sw_csa.transactions(user_id,created_at);
ALTER TABLE sw_csa.transactions ADD COLUMN IF NOT EXISTS balance_before bigint CHECK(balance_before>=0);
ALTER TABLE sw_csa.transactions ADD COLUMN IF NOT EXISTS entry_type text CHECK(entry_type IN('DEBIT','CREDIT','ROLLBACK'));
ALTER TABLE sw_csa.transactions ADD COLUMN IF NOT EXISTS original_transaction_id text;
CREATE UNIQUE INDEX IF NOT EXISTS csa_one_successful_reversal ON sw_csa.transactions(account_id,original_transaction_id)
 WHERE original_transaction_id IS NOT NULL AND result_status='OK';
CREATE TABLE IF NOT EXISTS sw_csa.ledger_entries (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 idempotency_key text NOT NULL UNIQUE,
 provider_account text NOT NULL,
 transaction_id text NOT NULL,
 round_id text,
 user_id text NOT NULL REFERENCES sw_rebuild.users(id),
 entry_type text NOT NULL CHECK(entry_type IN('DEBIT','CREDIT','ROLLBACK')),
 currency text NOT NULL CHECK(currency='ETB'),
 amount bigint NOT NULL CHECK(amount>0 AND amount<=9007199254740991),
 balance_before bigint NOT NULL CHECK(balance_before>=0 AND balance_before<=9007199254740991),
 balance_after bigint NOT NULL CHECK(balance_after>=0 AND balance_after<=9007199254740991),
 status text NOT NULL CHECK(status IN('OK','INSUFFICIENT_FUNDS')),
 metadata jsonb NOT NULL CHECK(jsonb_typeof(metadata)='object'),
 transfer_id text REFERENCES sw_rebuild.transfers(id),
 original_transaction_id text,
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(provider_account,transaction_id),
 FOREIGN KEY(provider_account,transaction_id) REFERENCES sw_csa.transactions(account_id,transaction_id),
 FOREIGN KEY(provider_account,original_transaction_id) REFERENCES sw_csa.transactions(account_id,transaction_id),
 CHECK(round_id IS NOT NULL OR coalesce(metadata->>'protocol'='legacy',false)),
 CHECK(coalesce(metadata->>'direction' IN('debit','credit'),false)),
 CHECK(entry_type='ROLLBACK' OR (entry_type='DEBIT' AND metadata->>'direction'='debit') OR (entry_type='CREDIT' AND metadata->>'direction'='credit')),
 CHECK((status='INSUFFICIENT_FUNDS' AND balance_before=balance_after AND transfer_id IS NULL)
 OR(status='OK' AND transfer_id IS NOT NULL AND
   ((metadata->>'direction'='debit' AND balance_after=balance_before-amount)
    OR(metadata->>'direction'='credit' AND balance_after=balance_before+amount))))
);
CREATE INDEX IF NOT EXISTS csa_ledger_user_created ON sw_csa.ledger_entries(user_id,created_at DESC);
CREATE INDEX IF NOT EXISTS csa_ledger_round ON sw_csa.ledger_entries(provider_account,round_id);
CREATE UNIQUE INDEX IF NOT EXISTS csa_ledger_one_reversal ON sw_csa.ledger_entries(provider_account,original_transaction_id)
 WHERE original_transaction_id IS NOT NULL AND status='OK';
CREATE OR REPLACE FUNCTION sw_csa.append_provider_ledger() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE before_amount bigint;
BEGIN
 IF NEW.amount_minor=0 THEN RETURN NEW; END IF;
 before_amount:=coalesce(NEW.balance_before,CASE WHEN NEW.result_status='INSUFFICIENT_FUNDS' THEN NEW.balance_after
  WHEN NEW.movement_type='debit' THEN NEW.balance_after+NEW.amount_minor ELSE NEW.balance_after-NEW.amount_minor END);
 INSERT INTO sw_csa.ledger_entries(idempotency_key,provider_account,transaction_id,round_id,user_id,entry_type,currency,amount,
  balance_before,balance_after,status,metadata,transfer_id,original_transaction_id,created_at)
 VALUES('csa:'||jsonb_build_array(NEW.account_id,NEW.transaction_id)::text,NEW.account_id,NEW.transaction_id,NEW.round_id,NEW.user_id,
  coalesce(NEW.entry_type,CASE WHEN NEW.rollback THEN 'ROLLBACK' WHEN NEW.movement_type='debit' THEN 'DEBIT' ELSE 'CREDIT' END),
  NEW.currency,NEW.amount_minor,before_amount,NEW.balance_after,NEW.result_status,
  jsonb_build_object('direction',NEW.movement_type,'providerRollback',NEW.rollback,'protocol',CASE WHEN NEW.entry_type IS NULL THEN 'legacy' ELSE 'official' END),
  NEW.transfer_id,NEW.original_transaction_id,NEW.created_at);
 RETURN NEW;
END $$;
DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_trigger WHERE tgrelid='sw_csa.transactions'::regclass AND tgname='csa_append_provider_ledger') THEN
 CREATE TRIGGER csa_append_provider_ledger AFTER INSERT ON sw_csa.transactions FOR EACH ROW EXECUTE FUNCTION sw_csa.append_provider_ledger(); END IF; END $$;
-- Import existing provider records without changing money, IDs or timestamps.
INSERT INTO sw_csa.ledger_entries(idempotency_key,provider_account,transaction_id,round_id,user_id,entry_type,currency,amount,
 balance_before,balance_after,status,metadata,transfer_id,original_transaction_id,created_at)
SELECT 'csa:'||jsonb_build_array(t.account_id,t.transaction_id)::text,t.account_id,t.transaction_id,t.round_id,t.user_id,
 coalesce(t.entry_type,CASE WHEN t.rollback THEN 'ROLLBACK' WHEN t.movement_type='debit' THEN 'DEBIT' ELSE 'CREDIT' END),t.currency,t.amount_minor,
 coalesce(t.balance_before,CASE WHEN t.result_status='INSUFFICIENT_FUNDS' THEN t.balance_after WHEN t.movement_type='debit' THEN t.balance_after+t.amount_minor ELSE t.balance_after-t.amount_minor END),
 t.balance_after,t.result_status,jsonb_build_object('direction',t.movement_type,'providerRollback',t.rollback,'protocol','legacy'),t.transfer_id,t.original_transaction_id,t.created_at
FROM sw_csa.transactions t WHERE t.amount_minor>0 ON CONFLICT DO NOTHING;
CREATE OR REPLACE FUNCTION sw_csa.immutable_financial_record() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'IMMUTABLE_FINANCIAL_RECORD' USING ERRCODE='55000'; END $$;
DO $$ DECLARE relation regclass; BEGIN
 FOREACH relation IN ARRAY ARRAY['sw_csa.transactions'::regclass,'sw_csa.ledger_entries'::regclass,'sw_rebuild.ledger'::regclass] LOOP
  IF NOT EXISTS(SELECT 1 FROM pg_trigger WHERE tgrelid=relation AND tgname='csa_immutable_financial_record') THEN
   EXECUTE format('CREATE TRIGGER csa_immutable_financial_record BEFORE UPDATE OR DELETE OR TRUNCATE ON %s FOR EACH STATEMENT EXECUTE FUNCTION sw_csa.immutable_financial_record()',relation);
  END IF;
 END LOOP;
END $$;
COMMIT;

-- NEW INSTALLATIONS ONLY. Do not run this file against the existing production schema.
-- These are established native columns/tables absent from the compact CSA test bootstrap.
BEGIN;
ALTER TABLE sw_rebuild.users ADD COLUMN IF NOT EXISTS parent_id text REFERENCES sw_rebuild.users(id);
ALTER TABLE sw_rebuild.transfers ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();
CREATE TABLE IF NOT EXISTS sw_rebuild.agent_payment_settings(user_id text PRIMARY KEY REFERENCES sw_rebuild.users(id),value jsonb NOT NULL CHECK(jsonb_typeof(value)='object'));
COMMIT;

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
