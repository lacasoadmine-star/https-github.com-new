-- Synthetic baseline in a newly created, opt-in local disposable database.
-- The exact existing slot DDL is loaded separately; no production migration.
CREATE SCHEMA sw_rebuild;
CREATE SCHEMA sw_native_library;
CREATE TABLE sw_rebuild.users(id text PRIMARY KEY,role text NOT NULL,status text NOT NULL);
CREATE TABLE sw_rebuild.sessions(token text PRIMARY KEY,user_id text NOT NULL REFERENCES sw_rebuild.users(id),expires bigint NOT NULL);
CREATE TABLE sw_rebuild.wallets(id text PRIMARY KEY REFERENCES sw_rebuild.users(id),balance bigint NOT NULL CHECK(balance>=0));
CREATE TABLE sw_rebuild.account_limits(user_id text PRIMARY KEY REFERENCES sw_rebuild.users(id),max_balance bigint);
CREATE TABLE sw_rebuild.transfers(id text PRIMARY KEY,sender text NOT NULL REFERENCES sw_rebuild.wallets(id),recipient text NOT NULL REFERENCES sw_rebuild.wallets(id),amount bigint NOT NULL CHECK(amount>0),kind text NOT NULL,actor text NOT NULL);
CREATE TABLE sw_rebuild.ledger(transfer_id text NOT NULL REFERENCES sw_rebuild.transfers(id),wallet_id text NOT NULL REFERENCES sw_rebuild.wallets(id),delta bigint NOT NULL,PRIMARY KEY(transfer_id,wallet_id));
CREATE TABLE sw_rebuild.rounds(id text PRIMARY KEY,user_id text NOT NULL,game text NOT NULL,bet bigint NOT NULL,payout bigint NOT NULL,outcome jsonb NOT NULL,settled_order bigserial UNIQUE NOT NULL);
CREATE TABLE sw_native_library.rounds(id text PRIMARY KEY,user_id text NOT NULL,game_id text NOT NULL,status text NOT NULL,created_at timestamptz NOT NULL DEFAULT now());
