-- Additive only. Existing canonical wallets, transfers and ledger are never recreated.
CREATE SCHEMA IF NOT EXISTS sw_deposits;
CREATE TABLE IF NOT EXISTS sw_deposits.intents(
 id uuid PRIMARY KEY,user_id text NOT NULL REFERENCES sw_rebuild.users(id),
 bank text NOT NULL CHECK(bank IN('telebirr','cbebirr')),payer_phone text NOT NULL,
 merchant_phone text NOT NULL,request_key text NOT NULL,
 status text NOT NULL DEFAULT 'created' CHECK(status IN('created','verifying','pending_review','credited','expired')),
 reference text,amount_minor bigint CHECK(amount_minor>0),verification_id text,
 transfer_id text UNIQUE REFERENCES sw_rebuild.transfers(id),reason text,
 created_at timestamptz NOT NULL,expires_at timestamptz NOT NULL,credited_at timestamptz,
 UNIQUE(user_id,request_key),UNIQUE(bank,reference),
 CHECK(expires_at>created_at),
 CHECK((status='credited')=(transfer_id IS NOT NULL)),
 CHECK(status<>'credited' OR (amount_minor IS NOT NULL AND verification_id IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS deposit_intents_user_created ON sw_deposits.intents(user_id,created_at DESC);
-- verified_payers is owned by the separately reviewed Telegram contact-proof module.
-- The deposit service fails closed if that table or a fresh verified binding is absent.
