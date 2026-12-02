-- Additive only. Existing users, wallets, transfers, ledger and pending withdrawals remain untouched.
CREATE SCHEMA IF NOT EXISTS sw_withdrawal_codes;
CREATE TABLE IF NOT EXISTS sw_withdrawal_codes.tickets (
 id uuid PRIMARY KEY,
 player_id text NOT NULL REFERENCES sw_rebuild.users(id),
 agent_id text NOT NULL REFERENCES sw_rebuild.users(id),
 client_key text NOT NULL,
 fingerprint text NOT NULL,
 amount_minor bigint NOT NULL CHECK(amount_minor>0),
 currency text NOT NULL CHECK(currency='ETB'),
 code_key_id text NOT NULL,
 code_hash text NOT NULL CHECK(length(code_hash)=64),
 hold_wallet_id text NOT NULL REFERENCES sw_rebuild.wallets(id),
 reserve_transfer_id text NOT NULL UNIQUE REFERENCES sw_rebuild.transfers(id),
 settlement_transfer_id text UNIQUE REFERENCES sw_rebuild.transfers(id),
 refund_transfer_id text UNIQUE REFERENCES sw_rebuild.transfers(id),
 status text NOT NULL DEFAULT 'pending' CHECK(status IN('pending','settled','cancelled')),
 created_at bigint NOT NULL,
 expires_at bigint NOT NULL,
 closed_at bigint,
 UNIQUE(player_id,client_key),
 CHECK(player_id<>agent_id AND player_id<>hold_wallet_id),
 CHECK((status='pending' AND closed_at IS NULL AND settlement_transfer_id IS NULL AND refund_transfer_id IS NULL)
 OR (status='settled' AND closed_at IS NOT NULL AND refund_transfer_id IS NULL AND (hold_wallet_id=agent_id OR settlement_transfer_id IS NOT NULL))
 OR (status='cancelled' AND closed_at IS NOT NULL AND refund_transfer_id IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS pending_agent_tickets ON sw_withdrawal_codes.tickets(agent_id,player_id) WHERE status='pending';
CREATE UNIQUE INDEX IF NOT EXISTS pending_agent_code ON sw_withdrawal_codes.tickets(agent_id,player_id,code_key_id,code_hash) WHERE status='pending';
CREATE TABLE IF NOT EXISTS sw_withdrawal_codes.events (
 id bigserial PRIMARY KEY,
 ticket_id uuid NOT NULL REFERENCES sw_withdrawal_codes.tickets(id),
 actor_id text NOT NULL REFERENCES sw_rebuild.users(id),
 event_type text NOT NULL CHECK(event_type IN('issued','settled','cancelled')),
 transfer_id text REFERENCES sw_rebuild.transfers(id),
 created_at bigint NOT NULL,
 UNIQUE(ticket_id,event_type)
);
CREATE OR REPLACE FUNCTION sw_withdrawal_codes.reject_event_mutation() RETURNS trigger
LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'WITHDRAWAL_AUDIT_IS_IMMUTABLE'; END $$;
DROP TRIGGER IF EXISTS immutable_withdrawal_events ON sw_withdrawal_codes.events;
CREATE TRIGGER immutable_withdrawal_events BEFORE UPDATE OR DELETE ON sw_withdrawal_codes.events
FOR EACH ROW EXECUTE FUNCTION sw_withdrawal_codes.reject_event_mutation();
CREATE TABLE IF NOT EXISTS sw_withdrawal_codes.attempts (
 scope text NOT NULL,
 window_start bigint NOT NULL,
 attempts integer NOT NULL CHECK(attempts>0),
 PRIMARY KEY(scope,window_start)
);
