import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {createDisposablePgM40} from './postgres-host.mjs';
const code=value=>error=>error.code===value;

test('M40 on real disposable PostgreSQL with current canonical callbacks and actual requested90 guard/facade',{timeout:120000,concurrency:false},async t=>{
  const h=await createDisposablePgM40({deterministic:true});
  const {binding,seed,body,gamble,snapshot,pool,raw,transaction,controls}=h;
  try{
    await t.test('same-key requests contend on real wallet row locks and create one balanced BET/WIN',async()=>{
      const p=await seed(),action=body(p),blocker=await pool.connect();let pending;
      try{
        await blocker.query('BEGIN');await raw.rawLockWallets(blocker,p.user);
        pending=Promise.allSettled(Array.from({length:12},()=>binding.spin(p.request,{...action})));
        const end=Date.now()+6000;let waiting=0;
        do{waiting=(await pool.query("SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname=current_database() AND wait_event_type='Lock' AND query LIKE 'SELECT id,balance FROM sw_rebuild.wallets%'")).rows[0].n;if(waiting>=12)break;await delay(25);}while(Date.now()<end);
        assert.equal(waiting,12);await blocker.query('COMMIT');
        const results=await pending;for(const value of results){assert.equal(value.status,'fulfilled',value.reason?.message);assert.deepEqual(value.value,results[0].value);}
      }finally{await blocker.query('ROLLBACK');blocker.release();if(pending)await pending;}
      const accepted=await snapshot(p);assert.equal(accepted.rounds.length,1);assert.equal(accepted.shared.length,1);assert.equal(accepted.transfers.length,2);assert.equal(accepted.ledger.length,4);assert.equal(accepted.transactions.length,2);
      assert.equal(accepted.ledger.reduce((sum,row)=>sum+BigInt(row.delta),0n),0n);
      assert.equal(accepted.wallets.find(row=>row.id===p.user).balance,'10000680');
      controls.accepting=false;controls.release=false;const before=await snapshot(p);assert.deepEqual(await binding.spin(p.request,{...action,replayOnly:true}),before.rounds[0].result_json);assert.deepEqual(await snapshot(p),before);controls.accepting=true;controls.release=true;
    });
    await t.test('a real SQL error after BET/WIN and native round insertion rolls every financial row back',async()=>{
      const p=await seed(),before=await snapshot(p);
      await pool.query(`CREATE FUNCTION sw_rebuild.m40_fixture_fail_shared() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
        IF NEW.game='ssg72_multi_hot_40_v1' THEN
          IF NOT EXISTS(SELECT1 FROM sw_nine.wallet_transactions WHERE user_id=NEW.user_id AND type='BET') THEN RAISE EXCEPTION 'M40_FIXTURE_DID_NOT_REACH_LEDGER';END IF;
          RAISE EXCEPTION 'M40_FIXTURE_AFTER_LEDGER';END IF;RETURN NEW;END $$`.replace('SELECT1','SELECT 1'));
      await pool.query('CREATE TRIGGER m40_fixture_fail_shared BEFORE INSERT ON sw_rebuild.rounds FOR EACH ROW EXECUTE FUNCTION sw_rebuild.m40_fixture_fail_shared()');
      try{await assert.rejects(binding.spin(p.request,body(p)),error=>error.code==='P0001'&&error.message.includes('M40_FIXTURE_AFTER_LEDGER'));assert.deepEqual(await snapshot(p),before);}
      finally{await pool.query('DROP TRIGGER m40_fixture_fail_shared ON sw_rebuild.rounds');await pool.query('DROP FUNCTION sw_rebuild.m40_fixture_fail_shared()');}
    });
    await t.test('actual M10 reservation floor reduces M40 house capacity without touching the held round',async()=>{
      const other=await seed({house:100010n}),p=await seed({sharedHouse:other.house}),heldId=randomUUID();
      await transaction(async client=>{
        await raw.rawLockWallets(client,other.user);
        await client.query('INSERT INTO sw_new_m10.rounds(round_id,user_id,game_id,request_key,stake_minor,win_minor,receipt) VALUES($1,$2,$3,$4,100,2000,$5)',[heldId,other.user,'zplay72_multi_hot_10_v1',randomUUID(),JSON.stringify({})]);
        await client.query('INSERT INTO sw_new_m10.reservations(round_id,user_id,house_wallet_id,amount_minor) VALUES($1,$2,$3,2000)',[heldId,other.user,other.house]);
      });
      const before=await snapshot(p),draws=controls.sampleCount;
      await assert.rejects(binding.spin(p.request,body(p)),code('HOUSE_RESERVE_INSUFFICIENT'));assert.equal(controls.sampleCount,draws);assert.deepEqual(await snapshot(p),before);
      await assert.rejects(transaction(client=>client.query('UPDATE sw_rebuild.wallets SET balance=1999 WHERE id=$1',[p.house])),error=>error.code==='P0001');
      assert.equal((await pool.query('SELECT amount_minor::text FROM sw_new_m10.reservations WHERE round_id=$1',[heldId])).rows[0].amount_minor,'2000');
    });
    await t.test('protected active native round and account maximum reject before a new real debit',async()=>{
      const p=await seed();await pool.query("INSERT INTO sw_native_library.rounds VALUES($1,$2,'habeshafortune5_native','active',now())",['protected-'+randomUUID(),p.user]);
      let before=await snapshot(p);await assert.rejects(binding.spin(p.request,body(p)),error=>error.message.includes('habeshafortune5_native'));assert.deepEqual(await snapshot(p),before);
      await pool.query("UPDATE sw_native_library.rounds SET status='settled' WHERE user_id=$1",[p.user]);await pool.query('UPDATE sw_rebuild.account_limits SET max_balance=10000000 WHERE user_id=$1',[p.user]);
      before=await snapshot(p);await assert.rejects(binding.spin(p.request,body(p)),code('ACCOUNT_BALANCE_LIMIT'));assert.deepEqual(await snapshot(p),before);
    });
    await t.test('actual parent/action uniqueness and concurrent gamble tabs permit only one expected attempt',async()=>{
      const p=await seed(),parent=await binding.spin(p.request,body(p));
      const results=await Promise.allSettled([binding.gamble(p.request,gamble(p,parent)),binding.gamble(p.request,gamble(p,parent))]);
      assert.equal(results.filter(row=>row.status==='fulfilled').length,1);assert.equal(results.find(row=>row.status==='rejected').reason.code,'GAMBLE_STATE_CHANGED');
      const rows=await snapshot(p);assert.equal(rows.actions.length,1);assert.equal(rows.transactions.filter(row=>row.type==='GAMBLE_BET').length,1);assert.equal(rows.ledger.reduce((sum,row)=>sum+BigInt(row.delta),0n),0n);
    });
    await t.test('reload returns the immutable actual latest gamble receipt even after the next loss disables X2',async()=>{
      const p=await seed(),parent=await binding.spin(p.request,body(p));
      const first=await binding.gamble(p.request,gamble(p,parent));
      const lost=await binding.gamble(p.request,gamble(p,parent,{choice:'BLACK',expectedAttempt:2,expectedStake:first.payout}));
      assert.equal(lost.payout,'0.00');const before=await snapshot(p),state=await binding.state(p.request);
      const stored=(await pool.query("SELECT result_json FROM sw_nine.actions WHERE parent_id=$1 AND kind='GAMBLE' ORDER BY attempt DESC LIMIT 1",[parent.roundId])).rows[0].result_json;
      assert.deepEqual(state.round.lastGamble,stored);assert.deepEqual(state.round.lastGamble,lost);
      assert.deepEqual(state.round.result,parent);assert.equal(state.round.gamble.expectedStake,'0.00');assert.equal(state.round.gamble.available,false);
      assert.deepEqual(await snapshot(p),before);
    });
    await t.test('action-journal SQL failure rolls back actual gamble debit and credit, then retry settles once',async()=>{
      const p=await seed(),parent=await binding.spin(p.request,body(p)),action=gamble(p,parent),before=await snapshot(p);
      await pool.query("CREATE FUNCTION sw_nine.m40_fixture_fail_action() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'M40_FIXTURE_ACTION_FAILURE';END $$");
      await pool.query('CREATE TRIGGER m40_fixture_fail_action BEFORE INSERT ON sw_nine.actions FOR EACH ROW EXECUTE FUNCTION sw_nine.m40_fixture_fail_action()');
      try{await assert.rejects(binding.gamble(p.request,action),error=>error.code==='P0001'&&error.message.includes('M40_FIXTURE_ACTION_FAILURE'));assert.deepEqual(await snapshot(p),before);}
      finally{await pool.query('DROP TRIGGER m40_fixture_fail_action ON sw_nine.actions');await pool.query('DROP FUNCTION sw_nine.m40_fixture_fail_action()');}
      const accepted=await binding.gamble(p.request,action);controls.x2=false;const after=await snapshot(p);assert.deepEqual(await binding.gamble(p.request,{...action,replayOnly:true}),accepted);assert.deepEqual(await snapshot(p),after);controls.x2=true;
    });
    await t.test('shared canonical order expires X2 after a later unrelated accepted round',async()=>{
      const p=await seed(),parent=await binding.spin(p.request,body(p));
      await pool.query('INSERT INTO sw_rebuild.rounds(id,user_id,game,bet,payout,outcome) VALUES($1,$2,$3,100,0,$4)',[randomUUID(),p.user,'retained_protected_game',JSON.stringify({fixture:true})]);
      const before=await snapshot(p);await assert.rejects(binding.gamble(p.request,gamble(p,parent)),code('GAMBLE_EXPIRED'));assert.deepEqual(await snapshot(p),before);
    });
    await t.test('real PostgreSQL session revalidation rejects a revoked account without writes',async()=>{
      const p=await seed();await pool.query("UPDATE sw_rebuild.users SET status='blocked' WHERE id=$1",[p.user]);const before=await snapshot(p);
      await assert.rejects(binding.spin(p.request,body(p)),code('ACTIVE_PLAYER_SESSION_REQUIRED'));assert.deepEqual(await snapshot(p),before);
    });
  }finally{await h.close();}
});
