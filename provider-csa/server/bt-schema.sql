BEGIN;
SELECT pg_advisory_xact_lock(hashtextextended('nextwin-bt-management-v1',0));
CREATE SCHEMA IF NOT EXISTS sw_bt;
CREATE TABLE IF NOT EXISTS sw_bt.settings(id integer PRIMARY KEY CHECK(id=1),telebirr_account text NOT NULL,cbebirr_account text NOT NULL,account_name text NOT NULL,revision bigint NOT NULL DEFAULT 1,updated_by text REFERENCES sw_rebuild.users(id),updated_at timestamptz NOT NULL DEFAULT now());
INSERT INTO sw_bt.settings(id,telebirr_account,cbebirr_account,account_name) VALUES(1,'0999999138','0986227776','Mustafa Maxamed Daahir') ON CONFLICT DO NOTHING;
ALTER TABLE sw_rebuild.deposits ADD COLUMN IF NOT EXISTS review_state text CHECK(review_state IN('VERIFIED','APPROVED','REJECTED'));
CREATE TABLE IF NOT EXISTS sw_bt.staff(user_id text PRIMARY KEY REFERENCES sw_rebuild.users(id),can_review boolean NOT NULL DEFAULT false,can_withdraw boolean NOT NULL DEFAULT false,updated_by text NOT NULL REFERENCES sw_rebuild.users(id),updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS sw_bt.deposit_reviews(deposit_id text PRIMARY KEY REFERENCES sw_rebuild.deposits(id),reference text NOT NULL UNIQUE,bank text NOT NULL CHECK(bank IN('telebirr','cbebirr')),amount bigint NOT NULL CHECK(amount>0),receiver_account text NOT NULL,proof jsonb NOT NULL,status text NOT NULL CHECK(status IN('VERIFIED','APPROVED','REJECTED')),reviewed_by text REFERENCES sw_rebuild.users(id),reason text NOT NULL DEFAULT '',transfer_id text UNIQUE REFERENCES sw_rebuild.transfers(id),created_at timestamptz NOT NULL DEFAULT now(),closed_at timestamptz,CHECK((status='VERIFIED')=(closed_at IS NULL)),CHECK((status='APPROVED')=(transfer_id IS NOT NULL)));
CREATE TABLE IF NOT EXISTS sw_bt.decisions(idempotency_key text PRIMARY KEY,actor_id text NOT NULL REFERENCES sw_rebuild.users(id),fingerprint text NOT NULL,response jsonb NOT NULL,created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS sw_bt.withdrawal_closures(withdrawal_id text PRIMARY KEY REFERENCES sw_rebuild.withdrawals(id),actor_id text NOT NULL REFERENCES sw_rebuild.users(id),transfer_id text UNIQUE NOT NULL REFERENCES sw_rebuild.transfers(id),closed_at timestamptz NOT NULL DEFAULT now());
CREATE OR REPLACE FUNCTION sw_bt.protect_review() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TG_OP='DELETE' OR OLD.status<>'VERIFIED' OR NEW.status='VERIFIED' OR (to_jsonb(NEW)-ARRAY['status','reviewed_by','reason','transfer_id','closed_at']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['status','reviewed_by','reason','transfer_id','closed_at']) THEN RAISE EXCEPTION 'BT_REVIEW_IS_IMMUTABLE'; END IF;RETURN NEW;END $$;
DROP TRIGGER IF EXISTS bt_review_immutable ON sw_bt.deposit_reviews;
CREATE TRIGGER bt_review_immutable BEFORE UPDATE OR DELETE ON sw_bt.deposit_reviews FOR EACH ROW EXECUTE FUNCTION sw_bt.protect_review();
CREATE OR REPLACE FUNCTION sw_bt.immutable() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'BT_DECISION_IS_IMMUTABLE';END $$;
DROP TRIGGER IF EXISTS bt_decision_immutable ON sw_bt.decisions;
CREATE TRIGGER bt_decision_immutable BEFORE UPDATE OR DELETE ON sw_bt.decisions FOR EACH ROW EXECUTE FUNCTION sw_bt.immutable();
DROP TRIGGER IF EXISTS bt_closure_immutable ON sw_bt.withdrawal_closures;
CREATE TRIGGER bt_closure_immutable BEFORE UPDATE OR DELETE ON sw_bt.withdrawal_closures FOR EACH ROW EXECUTE FUNCTION sw_bt.immutable();
CREATE TABLE IF NOT EXISTS sw_bt.channels (
 chat_id text PRIMARY KEY CHECK(chat_id ~ '^-[0-9]{5,19}$'), enabled boolean NOT NULL,
 owner_id text NOT NULL REFERENCES sw_rebuild.users(id), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS sw_bt.channel_posts (
 id uuid PRIMARY KEY, chat_id text NOT NULL REFERENCES sw_bt.channels(chat_id), owner_id text NOT NULL REFERENCES sw_rebuild.users(id),
 message text NOT NULL CHECK(length(message) BETWEEN 1 AND 1500),
 status text NOT NULL DEFAULT 'QUEUED' CHECK(status IN ('QUEUED','SENDING','SENT','FAILED','UNKNOWN','CANCELLED')),
 message_id bigint, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS bt_post_queue ON sw_bt.channel_posts(created_at) WHERE status='QUEUED';
COMMIT;
