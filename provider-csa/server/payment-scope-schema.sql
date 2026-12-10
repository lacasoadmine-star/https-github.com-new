BEGIN;
SET LOCAL lock_timeout='1500ms';
SET LOCAL statement_timeout='5000ms';
SELECT pg_advisory_xact_lock(hashtextextended('superwin:payment-scope:v1',0));
CREATE SCHEMA IF NOT EXISTS sw_payment_scope_v2;
CREATE TABLE IF NOT EXISTS sw_payment_scope_v2.settings(id integer PRIMARY KEY CHECK(id=1),version text NOT NULL,active boolean NOT NULL DEFAULT false,activated_at timestamptz,revision integer NOT NULL DEFAULT 1,source_sha256 text);
INSERT INTO sw_payment_scope_v2.settings(id,version,active,activated_at) VALUES(1,'agent-channel-90-v2',false,NULL) ON CONFLICT DO NOTHING;
-- Eligibility bookkeeping only. The canonical wallets and ledger own money.
CREATE TABLE IF NOT EXISTS sw_payment_scope_v2.terms(user_id text PRIMARY KEY,phone text NOT NULL,version text NOT NULL,accepted_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS sw_payment_scope_v2.agents(user_id text NOT NULL,agent_id text NOT NULL,active boolean NOT NULL DEFAULT true,linked_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(user_id,agent_id));
CREATE TABLE IF NOT EXISTS sw_payment_scope_v2.state(user_id text PRIMARY KEY,batch_id uuid,started_at timestamptz,required_minor bigint NOT NULL DEFAULT 0 CHECK(required_minor>=0),turnover_minor bigint NOT NULL DEFAULT 0 CHECK(turnover_minor>=0),protected_legacy_minor bigint NOT NULL DEFAULT 0 CHECK(protected_legacy_minor>=0),released boolean NOT NULL DEFAULT true);
CREATE TABLE IF NOT EXISTS sw_payment_scope_v2.deposits(transfer_id text PRIMARY KEY,user_id text NOT NULL,agent_id text NOT NULL,phone text NOT NULL,batch_id uuid NOT NULL,amount_minor bigint NOT NULL CHECK(amount_minor>0),created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS payment_deposits_user ON sw_payment_scope_v2.deposits(user_id,created_at DESC);
CREATE TABLE IF NOT EXISTS sw_payment_scope_v2.effects(transfer_id text PRIMARY KEY,user_id text NOT NULL,batch_id uuid,protected_spent bigint NOT NULL DEFAULT 0 CHECK(protected_spent>=0));
CREATE TABLE IF NOT EXISTS sw_payment_scope_v2.receipts(account_id text NOT NULL,transaction_id text NOT NULL,user_id text NOT NULL,batch_id uuid,game_id text,round_id text,legacy_refund_minor bigint NOT NULL DEFAULT 0,legacy_credit_minor bigint NOT NULL DEFAULT 0,PRIMARY KEY(account_id,transaction_id));
CREATE INDEX IF NOT EXISTS payment_receipts_round ON sw_payment_scope_v2.receipts(user_id,game_id,round_id);
CREATE TABLE IF NOT EXISTS sw_payment_scope_v2.audit(id uuid PRIMARY KEY,actor_id text NOT NULL,user_id text,event text NOT NULL,request_fingerprint text NOT NULL,details jsonb NOT NULL,created_at timestamptz NOT NULL DEFAULT now());

CREATE OR REPLACE FUNCTION sw_payment_scope_v2.record_transfer(tid text,source_id text,target_id text,n bigint,movement text,actor_id text) RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE s sw_payment_scope_v2.state%ROWTYPE; t sw_payment_scope_v2.terms%ROWTYPE; target_role text; source_role text; balance_now bigint; old_protected bigint; new_agent boolean;
BEGIN
 IF n<=0 OR NOT coalesce((SELECT active FROM sw_payment_scope_v2.settings WHERE id=1),false) THEN RETURN;END IF;
 IF movement='agent_transfer' THEN
  SELECT role INTO source_role FROM sw_rebuild.users WHERE id=source_id;
  SELECT role INTO target_role FROM sw_rebuild.users WHERE id=target_id;
  new_agent:=source_role IN('agent','cashier') AND target_role='player' AND actor_id=source_id;
 ELSE new_agent:=false;END IF;
 IF new_agent THEN
  -- Original writers already lock the Player wallet. The same row serializes
  -- first-deposit binding, Player enrollment and Owner address changes.
  PERFORM 1 FROM sw_rebuild.wallets WHERE id=target_id FOR UPDATE;
  IF NOT EXISTS(SELECT 1 FROM sw_payment_scope_v2.agents WHERE user_id=target_id) THEN
   INSERT INTO sw_payment_scope_v2.agents(user_id,agent_id)
   SELECT target_id,tr.sender FROM sw_rebuild.transfers tr JOIN sw_rebuild.users u ON u.id=tr.sender
   WHERE tr.recipient=target_id AND tr.kind='agent_transfer' AND tr.actor=tr.sender AND tr.amount>0
     AND tr.id<>tid AND u.role IN('agent','cashier') AND u.status='active'
   GROUP BY tr.sender ORDER BY max(tr.created_at) DESC,tr.sender LIMIT 2;
  END IF;
  IF NOT EXISTS(SELECT 1 FROM sw_payment_scope_v2.agents WHERE user_id=target_id AND agent_id=source_id AND active) THEN
   IF (SELECT count(*) FROM sw_payment_scope_v2.agents WHERE user_id=target_id AND active)>=2 THEN RAISE EXCEPTION 'TWO_PAYMENT_AGENTS_ONLY' USING ERRCODE='P4102';END IF;
   INSERT INTO sw_payment_scope_v2.agents(user_id,agent_id)VALUES(target_id,source_id)ON CONFLICT(user_id,agent_id)DO UPDATE SET active=true;
  END IF;
  SELECT * INTO t FROM sw_payment_scope_v2.terms WHERE user_id=target_id FOR UPDATE;
  IF NOT FOUND THEN RETURN;END IF;
  SELECT * INTO s FROM sw_payment_scope_v2.state WHERE user_id=target_id FOR UPDATE;
  SELECT balance+CASE WHEN current_setting('superwin.native_before_balance',true)='on' THEN n ELSE 0 END INTO balance_now FROM sw_rebuild.wallets WHERE id=target_id;
  IF NOT FOUND OR balance_now<n THEN RAISE EXCEPTION 'PAYMENT_STATE_UNAVAILABLE' USING ERRCODE='P4106';END IF;
  IF s.user_id IS NULL OR s.released THEN
   INSERT INTO sw_payment_scope_v2.state(user_id,batch_id,started_at,required_minor,protected_legacy_minor,released)
   VALUES(target_id,gen_random_uuid(),clock_timestamp(),ceil(n::numeric*9/10)::bigint,balance_now-n,false)
   ON CONFLICT(user_id)DO UPDATE SET batch_id=EXCLUDED.batch_id,started_at=EXCLUDED.started_at,required_minor=EXCLUDED.required_minor,turnover_minor=0,protected_legacy_minor=EXCLUDED.protected_legacy_minor,released=false RETURNING * INTO s;
  ELSE
   UPDATE sw_payment_scope_v2.state SET required_minor=required_minor+ceil(n::numeric*9/10)::bigint WHERE user_id=target_id RETURNING * INTO s;
  END IF;
  INSERT INTO sw_payment_scope_v2.deposits VALUES(tid,target_id,source_id,t.phone,s.batch_id,n,clock_timestamp());
  RETURN;
 END IF;
 IF movement='agent_withdrawal' AND EXISTS(SELECT 1 FROM sw_payment_scope_v2.agents WHERE user_id=source_id) AND NOT EXISTS(SELECT 1 FROM sw_payment_scope_v2.agents WHERE user_id=source_id AND agent_id=target_id AND active) AND (SELECT role FROM sw_rebuild.users WHERE id=actor_id)<>'owner' THEN RAISE EXCEPTION 'BOUND_PAYMENT_AGENT_REQUIRED' USING ERRCODE='P4103';END IF;
 -- Original transfers already hold canonical wallet locks. Always lock policy
 -- rows after them, in the same per-player order, never a global money lock.
 FOR s IN SELECT * FROM sw_payment_scope_v2.state WHERE user_id=ANY(ARRAY[source_id,target_id]) ORDER BY user_id FOR UPDATE LOOP
  SELECT balance+CASE WHEN current_setting('superwin.native_before_balance',true)='on' THEN CASE WHEN s.user_id=source_id THEN -n ELSE n END ELSE 0 END INTO balance_now FROM sw_rebuild.wallets WHERE id=s.user_id;
  IF s.user_id=source_id THEN
   old_protected:=s.protected_legacy_minor;
   IF NOT s.released AND movement IN('withdrawal_hold','agent_withdrawal') AND n>least(old_protected,balance_now+n) THEN RAISE EXCEPTION 'NEW_DEPOSIT_PLAYTHROUGH_REQUIRED' USING ERRCODE='P4104';END IF;
   IF movement='agent_withdrawal' AND NOT EXISTS(SELECT 1 FROM sw_payment_scope_v2.agents WHERE user_id=source_id AND agent_id=target_id AND active) AND (SELECT role FROM sw_rebuild.users WHERE id=actor_id)<>'owner' THEN RAISE EXCEPTION 'BOUND_PAYMENT_AGENT_REQUIRED' USING ERRCODE='P4103';END IF;
   UPDATE sw_payment_scope_v2.state SET protected_legacy_minor=CASE WHEN movement IN('withdrawal_hold','agent_withdrawal') OR movement IN('bet','gamble_bet','provider_bet') AND tid NOT LIKE 'csa:%' THEN greatest(0,old_protected-n) ELSE least(old_protected,balance_now) END WHERE user_id=s.user_id;
   INSERT INTO sw_payment_scope_v2.effects VALUES(tid,s.user_id,s.batch_id,greatest(0,old_protected-least(old_protected,balance_now))) ON CONFLICT DO NOTHING;
  ELSIF NOT(movement='win' AND tid LIKE 'csa:%') THEN
   -- Previously reserved withdrawals, verified bank deposits, old native wins
   -- and funded administrative corrections retain their original eligibility.
   UPDATE sw_payment_scope_v2.state SET protected_legacy_minor=least(balance_now,protected_legacy_minor+n) WHERE user_id=s.user_id;
  END IF;
 END LOOP;
END $$;

CREATE OR REPLACE FUNCTION sw_payment_scope_v2.record_csa(a text,tx text,uid text,game text,round_key text,direction text,n bigint,is_rollback boolean,result text,transfer_key text,original_tx text) RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE s sw_payment_scope_v2.state%ROWTYPE; old_bets numeric; all_bets numeric; eligible bigint:=0; spent bigint:=0; restored bigint:=0; current_activity bigint:=0; original_batch uuid;
BEGIN
 IF result<>'OK' OR n<=0 OR NOT coalesce((SELECT active FROM sw_payment_scope_v2.settings WHERE id=1),false) THEN RETURN;END IF;
 SELECT * INTO s FROM sw_payment_scope_v2.state WHERE user_id=uid FOR UPDATE;
 IF NOT FOUND THEN RETURN;END IF;
 INSERT INTO sw_payment_scope_v2.receipts(account_id,transaction_id,user_id,batch_id,game_id,round_id)VALUES(a,tx,uid,s.batch_id,game,round_key)ON CONFLICT DO NOTHING;
 IF NOT FOUND THEN RETURN;END IF;
 IF direction='debit' AND NOT is_rollback THEN
  UPDATE sw_payment_scope_v2.state SET turnover_minor=turnover_minor+n,released=(turnover_minor+n>=required_minor) WHERE user_id=uid;
 ELSIF direction='credit' AND is_rollback THEN
  IF original_tx IS NOT NULL THEN
   SELECT r.batch_id,coalesce(e.protected_spent,0) INTO original_batch,spent FROM sw_csa.transactions t LEFT JOIN sw_payment_scope_v2.receipts r ON r.account_id=t.account_id AND r.transaction_id=t.transaction_id AND r.user_id=uid LEFT JOIN sw_payment_scope_v2.effects e ON e.transfer_id=t.transfer_id AND e.batch_id=s.batch_id WHERE t.account_id=a AND t.transaction_id=original_tx AND t.user_id=uid;
   current_activity:=CASE WHEN original_batch=s.batch_id THEN n ELSE 0 END;
   IF original_batch IS DISTINCT FROM s.batch_id THEN spent:=n;END IF;
  ELSE
   SELECT coalesce(sum(e.protected_spent),0)::bigint INTO spent FROM sw_csa.transactions t JOIN sw_payment_scope_v2.effects e ON e.transfer_id=t.transfer_id AND e.batch_id=s.batch_id WHERE t.account_id=a AND t.user_id=uid AND t.game_id IS NOT DISTINCT FROM game AND t.round_id IS NOT DISTINCT FROM round_key AND t.movement_type='debit' AND NOT t.rollback;
   SELECT coalesce(sum(legacy_refund_minor),0)::bigint INTO restored FROM sw_payment_scope_v2.receipts WHERE user_id=uid AND batch_id=s.batch_id AND game_id IS NOT DISTINCT FROM game AND round_id IS NOT DISTINCT FROM round_key;
   SELECT coalesce(sum(t.amount_minor)FILTER(WHERE r.batch_id=s.batch_id),0),coalesce(sum(t.amount_minor)FILTER(WHERE r.batch_id IS DISTINCT FROM s.batch_id),0) INTO all_bets,old_bets FROM sw_csa.transactions t LEFT JOIN sw_payment_scope_v2.receipts r ON r.account_id=t.account_id AND r.transaction_id=t.transaction_id AND r.user_id=uid WHERE t.account_id=a AND t.user_id=uid AND t.game_id IS NOT DISTINCT FROM game AND t.round_id IS NOT DISTINCT FROM round_key AND t.movement_type='debit' AND NOT t.rollback AND t.result_status='OK';
   current_activity:=least(n,coalesce(all_bets,0)::bigint);
   IF coalesce(all_bets,0)=0 AND coalesce(old_bets,0)>0 THEN spent:=n;restored:=0;END IF;
  END IF;
  eligible:=least(n,greatest(0,coalesce(spent,0)-restored));
  UPDATE sw_payment_scope_v2.receipts SET legacy_refund_minor=eligible WHERE account_id=a AND transaction_id=tx;
  UPDATE sw_payment_scope_v2.state SET turnover_minor=greatest(0,turnover_minor-current_activity),released=(greatest(0,turnover_minor-current_activity)>=required_minor),protected_legacy_minor=protected_legacy_minor+eligible WHERE user_id=uid;
 ELSIF direction='credit' AND NOT is_rollback THEN
  IF round_key IS NOT NULL THEN
   SELECT coalesce(sum(t.amount_minor)FILTER(WHERE r.batch_id IS DISTINCT FROM s.batch_id),0),coalesce(sum(t.amount_minor),0) INTO old_bets,all_bets FROM sw_csa.transactions t LEFT JOIN sw_payment_scope_v2.receipts r ON r.account_id=t.account_id AND r.transaction_id=t.transaction_id AND r.user_id=uid WHERE t.account_id=a AND t.user_id=uid AND t.game_id IS NOT DISTINCT FROM game AND t.round_id=round_key AND t.movement_type='debit' AND NOT t.rollback AND t.result_status='OK';
  END IF;
  eligible:=CASE WHEN coalesce(all_bets,0)=0 THEN n ELSE floor(n::numeric*old_bets/all_bets)::bigint END;
  UPDATE sw_payment_scope_v2.receipts SET legacy_credit_minor=eligible WHERE account_id=a AND transaction_id=tx;
  UPDATE sw_payment_scope_v2.state SET protected_legacy_minor=protected_legacy_minor+eligible WHERE user_id=uid;
 ELSIF direction='debit' AND is_rollback THEN
  IF original_tx IS NOT NULL THEN SELECT legacy_credit_minor INTO eligible FROM sw_payment_scope_v2.receipts WHERE account_id=a AND transaction_id=original_tx AND user_id=uid AND batch_id=s.batch_id;END IF;
  IF eligible IS NULL OR original_tx IS NULL THEN
   IF round_key IS NOT NULL THEN SELECT coalesce(sum(t.amount_minor)FILTER(WHERE r.batch_id IS DISTINCT FROM s.batch_id),0),coalesce(sum(t.amount_minor),0) INTO old_bets,all_bets FROM sw_csa.transactions t LEFT JOIN sw_payment_scope_v2.receipts r ON r.account_id=t.account_id AND r.transaction_id=t.transaction_id AND r.user_id=uid WHERE t.account_id=a AND t.user_id=uid AND t.game_id IS NOT DISTINCT FROM game AND t.round_id=round_key AND t.movement_type='debit' AND NOT t.rollback AND t.result_status='OK';END IF;
   eligible:=CASE WHEN coalesce(all_bets,0)=0 THEN n ELSE floor(n::numeric*old_bets/all_bets)::bigint END;
  END IF;
  SELECT coalesce(protected_spent,0) INTO spent FROM sw_payment_scope_v2.effects WHERE transfer_id=transfer_key AND user_id=uid AND batch_id=s.batch_id;
  UPDATE sw_payment_scope_v2.state SET protected_legacy_minor=greatest(0,protected_legacy_minor-greatest(0,least(n,eligible)-coalesce(spent,0))) WHERE user_id=uid;
 END IF;
END $$;
COMMIT;
