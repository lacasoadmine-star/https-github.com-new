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
