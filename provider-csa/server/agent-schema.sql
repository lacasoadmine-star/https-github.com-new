BEGIN;
SELECT pg_advisory_xact_lock(hashtextextended('nextwin-agent-finance-v1',0));
CREATE SCHEMA IF NOT EXISTS sw_agent;
CREATE TABLE IF NOT EXISTS sw_agent.settings(id integer PRIMARY KEY CHECK(id=1),activated_at timestamptz NOT NULL DEFAULT now());
INSERT INTO sw_agent.settings(id) VALUES(1) ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS sw_agent.policies(
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 agent_id text REFERENCES sw_rebuild.users(id),
 deposit_bps integer NOT NULL CHECK(deposit_bps BETWEEN 0 AND 10000),
 withdrawal_bps integer NOT NULL CHECK(withdrawal_bps BETWEEN 0 AND 10000),
 actor_id text REFERENCES sw_rebuild.users(id),effective_at timestamptz NOT NULL DEFAULT now());
INSERT INTO sw_agent.policies(deposit_bps,withdrawal_bps)
 SELECT 800,500 WHERE NOT EXISTS(SELECT 1 FROM sw_agent.policies);
CREATE INDEX IF NOT EXISTS agent_policy_at ON sw_agent.policies(agent_id,effective_at DESC,id DESC);
CREATE TABLE IF NOT EXISTS sw_agent.settlements(
 id text PRIMARY KEY REFERENCES sw_rebuild.transfers(id),idempotency_key text UNIQUE NOT NULL,
 owner_id text NOT NULL REFERENCES sw_rebuild.users(id),agent_id text NOT NULL REFERENCES sw_rebuild.users(id),
 through_day date NOT NULL,amount bigint NOT NULL CHECK(amount>0),response jsonb NOT NULL,created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS sw_agent.commissions(
 source_id text PRIMARY KEY REFERENCES sw_rebuild.transfers(id),agent_id text NOT NULL REFERENCES sw_rebuild.users(id),
 funder_id text NOT NULL REFERENCES sw_rebuild.users(id),basis text NOT NULL CHECK(basis IN('deposit','withdrawal')),
 source_amount bigint NOT NULL CHECK(source_amount>0),rate_bps integer NOT NULL CHECK(rate_bps BETWEEN 0 AND 10000),
 amount bigint NOT NULL CHECK(amount>=0),earned_at timestamptz NOT NULL,earned_day date NOT NULL,
 settlement_id text REFERENCES sw_agent.settlements(id));
CREATE INDEX IF NOT EXISTS agent_commission_day ON sw_agent.commissions(agent_id,earned_day DESC);
CREATE INDEX IF NOT EXISTS agent_commission_due ON sw_agent.commissions(funder_id,agent_id,earned_day) WHERE settlement_id IS NULL;
CREATE OR REPLACE FUNCTION sw_agent.accrue_commission() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE kind text; staff sw_rebuild.users%ROWTYPE; owner_key text; policy sw_agent.policies%ROWTYPE; rate integer;
BEGIN
 IF NEW.created_at < (SELECT activated_at FROM sw_agent.settings WHERE id=1) THEN RETURN NEW; END IF;
 IF NEW.kind IN('telebirr_deposit','cbebirr_deposit') AND NEW.sender='external-clearing' AND EXISTS(SELECT 1 FROM sw_rebuild.users WHERE id=NEW.recipient AND role='player') THEN kind:='deposit';
 ELSIF NEW.kind='agent_transfer' AND NEW.sender=NEW.actor AND EXISTS(SELECT 1 FROM sw_rebuild.users WHERE id=NEW.recipient AND role='player') THEN kind:='deposit';
 ELSIF NEW.kind='agent_withdrawal' AND NEW.recipient=NEW.actor AND EXISTS(SELECT 1 FROM sw_rebuild.users WHERE id=NEW.sender AND role='player') THEN kind:='withdrawal';
 ELSIF NEW.kind='agent_cash_withdrawal' AND NEW.recipient=NEW.actor AND NEW.sender='escrow' THEN kind:='withdrawal';
 ELSE RETURN NEW; END IF;
 SELECT * INTO staff FROM sw_rebuild.users WHERE id=NEW.actor AND role IN('agent','cashier') AND status='active';
 IF NOT FOUND THEN RETURN NEW; END IF;
 WITH RECURSIVE ancestors AS (
 SELECT id,parent_id,role,status,ARRAY[id] AS path FROM sw_rebuild.users WHERE id=staff.parent_id
 UNION ALL SELECT u.id,u.parent_id,u.role,u.status,a.path||u.id FROM sw_rebuild.users u JOIN ancestors a ON u.id=a.parent_id WHERE NOT u.id=ANY(a.path)
 ) SELECT id INTO owner_key FROM ancestors WHERE role='owner' AND status='active' LIMIT 1;
 IF owner_key IS NULL THEN RETURN NEW; END IF;
 SELECT * INTO policy FROM sw_agent.policies p WHERE (p.agent_id=staff.id OR p.agent_id IS NULL) AND p.effective_at<=NEW.created_at
 ORDER BY (p.agent_id IS NOT NULL) DESC,p.effective_at DESC,p.id DESC LIMIT 1;
 IF NOT FOUND THEN RETURN NEW; END IF;
 rate:=CASE WHEN kind='deposit' THEN policy.deposit_bps ELSE policy.withdrawal_bps END;
 INSERT INTO sw_agent.commissions(source_id,agent_id,funder_id,basis,source_amount,rate_bps,amount,earned_at,earned_day)
 VALUES(NEW.id,staff.id,owner_key,kind,NEW.amount,rate,floor(NEW.amount::numeric*rate/10000)::bigint,NEW.created_at,(NEW.created_at AT TIME ZONE 'Africa/Addis_Ababa')::date)
 ON CONFLICT(source_id) DO NOTHING;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS nextwin_agent_commission ON sw_rebuild.transfers;
CREATE TRIGGER nextwin_agent_commission AFTER INSERT ON sw_rebuild.transfers FOR EACH ROW EXECUTE FUNCTION sw_agent.accrue_commission();
CREATE OR REPLACE FUNCTION sw_agent.protect_commission() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' OR OLD.settlement_id IS NOT NULL OR NEW.settlement_id IS NULL OR
 (to_jsonb(NEW)-'settlement_id') IS DISTINCT FROM (to_jsonb(OLD)-'settlement_id') THEN RAISE EXCEPTION 'COMMISSION_IS_IMMUTABLE'; END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS commission_immutable ON sw_agent.commissions;
CREATE TRIGGER commission_immutable BEFORE UPDATE OR DELETE ON sw_agent.commissions FOR EACH ROW EXECUTE FUNCTION sw_agent.protect_commission();
CREATE OR REPLACE FUNCTION sw_agent.immutable_record() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'AGENT_RECORD_IS_IMMUTABLE';END $$;
DROP TRIGGER IF EXISTS settlement_immutable ON sw_agent.settlements;
CREATE TRIGGER settlement_immutable BEFORE UPDATE OR DELETE ON sw_agent.settlements FOR EACH ROW EXECUTE FUNCTION sw_agent.immutable_record();
DROP TRIGGER IF EXISTS policy_immutable ON sw_agent.policies;
CREATE TRIGGER policy_immutable BEFORE UPDATE OR DELETE ON sw_agent.policies FOR EACH ROW EXECUTE FUNCTION sw_agent.immutable_record();
-- Old in-flight API instances cannot also pay a source owned by the new daily ledger.
CREATE OR REPLACE FUNCTION sw_agent.guard_legacy_commission() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN IF EXISTS(SELECT 1 FROM sw_agent.commissions WHERE source_id=NEW.source_id) THEN RAISE EXCEPTION 'USE_DAILY_COMMISSION_APPROVAL';END IF;RETURN NEW;END $$;
DROP TRIGGER IF EXISTS daily_commission_cutover ON sw_rebuild.commission_items;
CREATE TRIGGER daily_commission_cutover BEFORE INSERT ON sw_rebuild.commission_items FOR EACH ROW EXECUTE FUNCTION sw_agent.guard_legacy_commission();
COMMIT;
