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
COMMIT;
