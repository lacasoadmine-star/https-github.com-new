import {mixedSessions,providerPostings} from './provider-postings.mjs';
import {createControlCenter} from './control-center.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac, randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import pg from 'pg';
import {providerPlayerId} from './contract.mjs';
import {createCsaPostgresStore, SQL} from './postgres.mjs';
import {createCsaWalletHandler} from './handler.mjs';
import {withBalanceSnapshots} from './balance-snapshot.mjs';
import {createCallbackQueue} from './callback-queue.mjs';
import {createCreditInbox,settlementSnapshot} from './credit-inbox.mjs';
import {providerDelivery} from './provider-delivery.mjs';
import {payoutCoverage} from './cash-audit.mjs';
import {settlementContext, assertCreditGrant} from './credit-context.mjs';
import {swBoundGrant, SETTLED_ROUND_GRANT_SQL} from './wallet-stable-player.mjs';

test('signed game results across funding, withdrawals and session changes',async t=>{
 const url=new URL('postgres://postgres:csa-local-test-only@127.0.0.1:55432/csa_qa');
 const root=new pg.Pool({connectionString:url.href,max:1}),db='outcomes_'+randomUUID().replaceAll('-','');
 await root.query('CREATE DATABASE '+db);
 url.pathname='/'+db;
 const env={DATABASE_URL:url.href,CSA_KEY_ID:'test-account',CSA_SECRET:'fixture-only'};
 const pool=new pg.Pool({connectionString:url.href,max:8}),writes=new pg.Pool({connectionString:url.href,max:4});
 const player=user=>providerPlayerId(env.CSA_KEY_ID,user);
 let inbox;
 try{
  await pool.query(await readFile(new URL('./schema.sql',import.meta.url),'utf8'));
  // The public store lacks the private runtime's play_session_id insert.
  // Supply only this fixture column, keyed by the test's player and game.
  await pool.query(`INSERT INTO sw_rebuild.users(id,role,status) VALUES
    ('a','player','active'),('b','player','active'),('agent','agent','active'),('house','system','active');
    INSERT INTO sw_rebuild.wallets VALUES('a',0),('b',0),('agent',100000),('house',100000);
    CREATE TABLE sw_rebuild.withdrawals(id text,user_id text,status text);
    CREATE TABLE sw_csa.play_sessions(id uuid PRIMARY KEY,account_id text,user_id text,player_id text,
     provider_player_id text,currency text,game_id text,expires bigint,state text,auth_hash text);
    ALTER TABLE sw_csa.transactions ADD COLUMN play_session_id uuid;
    CREATE FUNCTION fixture_grant() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
     SELECT id INTO STRICT NEW.play_session_id FROM sw_csa.play_sessions
      WHERE player_id=NEW.player_id AND user_id=NEW.user_id AND game_id=NEW.game_id;
     RETURN NEW;
    END $$;
    CREATE TRIGGER fixture_grant BEFORE INSERT ON sw_csa.transactions FOR EACH ROW EXECUTE FUNCTION fixture_grant();`);
  const sessions={};
  for(const user of ['a','b']){
   await pool.query("INSERT INTO sw_csa.players(account_id,player_id,currency,user_id,email,phone) VALUES($1,$2,'ETB',$3,$4,'+251911000001')",
    [env.CSA_KEY_ID,player(user),user,user+'@example.test']);
   for(const game of ['A','B']){
    const id=sessions[user+game]=randomUUID();
    await pool.query("INSERT INTO sw_csa.play_sessions VALUES($1,$2,$3,$4,NULL,'ETB',$5,9999999999999,'active',NULL)",
     [id,env.CSA_KEY_ID,user,player(user),game]);
   }
   await pool.query(SQL.transfer,['agent',user,1000,'deposit-'+user,'agent_transfer','agent']);
  }
  const store=createCsaPostgresStore({pool,accountId:env.CSA_KEY_ID});
  const handler=createCsaWalletHandler({store,keyId:env.CSA_KEY_ID,secret:env.CSA_SECRET});
  let pause;
  const app=withBalanceSnapshots({fetch:async req=>{
   const m=settlementContext.getStore();
   if(m){
    const {rows}=await pool.query(SETTLED_ROUND_GRANT_SQL,[env.CSA_KEY_ID,m.player_id,m.round_id,m.game_id,m.user_id,m.currency]);
    const grant=swBoundGrant(m,{play_id:sessions[m.user_id+m.game_id],game_id:m.game_id,state:'active',expires:9999999999999},
     rows[0]?.play_session_id,rows.length>1);
    assertCreditGrant(grant,m.user_id,m);
   }
   if(pause&&!m){const wait=pause;pause=null;await wait();}
   return handler.handle(req);
  }},{env,pool,movementPool:writes,movementQueue:createCallbackQueue()});
  inbox=await createCreditInbox({pool,application:app,env,automatic:false});
  const deliver=providerDelivery({...app,creditInbox:inbox},env);
  async function send(user,game,round,type,amount,extra={},strict=false){
   const id=[user,game,round,type].join('-');
   const raw=JSON.stringify(strict?{action:type,userId:player(user),currency:'ETB',amount,gameId:game,roundId:round,transactionId:id,...extra}:
    {type,player_id:player(user),currency:'ETB',amount,game_id:game,round_id:round,transaction_id:id,...extra});
   const ts=String(Math.floor(Date.now()/1000));
   const req=new Request('https://fixture.invalid'+(strict?'/api/wallet/callback/'+type:'/api/csa/wallet'),
    {method:'POST',body:raw,headers:{'content-type':'application/json','x-csa-key-id':env.CSA_KEY_ID,'x-csa-timestamp':ts,
     'x-csa-signature':createHmac('sha256',env.CSA_SECRET).update(ts+'.'+raw).digest('hex')}});
   return (await deliver(req)).json();
  }
  await t.test('one deposit, first win, losing round, paid withdrawal and later win on another title',async()=>{
   assert.equal((await send('a','A','1','debit',100)).balance,900);
   assert.equal((await send('a','A','1','credit',300)).balance,1200);
   assert.equal((await send('a','A','2','debit',100)).balance,1100);
   assert.equal((await send('a','A','2','credit',0)).balance,1100);
   await pool.query(SQL.transfer,['a','agent',900,'cash-out','agent_withdrawal','agent']);
   assert.equal((await send('a','B','1','debit',200,{},true)).balance,0);
   await pool.query("UPDATE sw_csa.play_sessions SET state='ended' WHERE id=$1",[sessions.aB]);
   const late=()=>send('a','B','1','credit',400,{},true);
   for(const result of await Promise.all([late(),late()]))assert.deepEqual(result,{status:'OK',balance:400,roundId:'1',winAmount:400});
   assert.equal((await send('b','B','1','credit',400)).status,'ERROR');
   assert.equal((await send('b','B','1','debit',1100)).status,'INSUFFICIENT_FUNDS');
   assert.equal((await send('b','B','1','credit',400)).status,'ERROR');
  });
  await t.test('provider receipts stay separate from cashier debits, blank wins and browser identities',async()=>{
   const r=await providerPostings(pool,env.CSA_KEY_ID);
   assert.deepEqual([r.positive,r.players,r.games,r.needs_review,r.verified],[2,1,2,0,2]);
   assert.equal(r.adjacent_credited_pairs,0);
   assert.equal(r.first_observed_credited,2);
   const c=await pool.connect();
   try{
    await c.query('BEGIN');
    await c.query("UPDATE sw_csa.play_sessions SET game_id='unrelated' WHERE user_id='a' AND game_id='A'");
    assert.equal((await providerPostings(c,env.CSA_KEY_ID)).needs_review,1);
   }finally{await c.query('ROLLBACK');c.release()}
   const api=createControlCenter({pool,env});
   const make=(cookie)=>new Request('https://agentsystem.superwinn.net/api/control-center?section=provider-postings',{headers:{cookie}});
   const a='sw_session='+'a'.repeat(64),b='sw_session='+'b'.repeat(64);
   assert(!mixedSessions(make(a+'; other=123')));
   assert(!mixedSessions(make(a+'; '+a)));
   assert(mixedSessions(make(a+'; '+b)));
   assert.equal((await api(make(a+'; '+b))).status,401);
  });
  await t.test('a win arriving during its own debit waits for commit, then credits once',async()=>{
   const entered=Promise.withResolvers(),resume=Promise.withResolvers();
   pause=()=>{entered.resolve();return resume.promise;};
   const debit=send('b','A','3','debit',100);
   await entered.promise;
   const credit=send('b','A','3','credit',200);
   const timer=setTimeout(resume.resolve,150);
   try{
    assert.deepEqual(await credit,{status:'OK',balance:1100});
    assert.equal((await send('b','A','3','credit',200)).balance,1100);
   }finally{clearTimeout(timer);resume.resolve();await debit;}
  });
  await t.test('signed bonus accepts the exact active session only',async()=>{
   const bonus=id=>send('a','A','bonus','credit',50,{session_id:id,reason:'bonus'});
   assert.equal((await bonus(sessions.bA)).status,'ERROR');
   assert.equal((await bonus(sessions.aB)).status,'ERROR');
   assert.equal((await send('a','B','bonus','credit',50,{session_id:sessions.aB,reason:'bonus'})).status,'ERROR');
   assert.deepEqual(await bonus(sessions.aA),{status:'OK',balance:450});
  });
  await t.test('a concurrent refused stake cannot authorize a win, even with a session',async()=>{
   const entered=Promise.withResolvers(),resume=Promise.withResolvers();
   pause=()=>{entered.resolve();return resume.promise;};
   const debit=send('b','B','4','debit',9999,{},true);
   await entered.promise;
   const credit=send('b','B','4','credit',100,{},true);
   const timer=setTimeout(resume.resolve,1000);
   try{
    // A different player with the same round and game cannot share the pending stake.
    assert.equal((await send('a','B','4','credit',100)).status,'ERROR');
    assert.equal((await send('b','A','4','credit',100,{session_id:sessions.bA})).status,'ERROR');
   }finally{clearTimeout(timer);resume.resolve();}
   assert.equal((await debit).status,'INSUFFICIENT_FUNDS');
   assert.equal((await credit).status,'ERROR');
  });
  await t.test('a second deposit does not gate payouts, reporting distinguishes it from the first',async()=>{
   await pool.query(SQL.transfer,['agent','b',100,'second-deposit','agent_transfer','agent']);
   assert.equal((await send('b','B','5','debit',100)).balance,1100);
   assert.equal((await send('b','B','5','credit',600)).balance,1700);
   assert.deepEqual(await payoutCoverage(pool,env.CSA_KEY_ID),
    {postings:5,games:2,after_one_deposit:4,after_withdrawal:2,repeat_players_after_one:1,repeat_players_after_cashout:1,repeat_cashout_postings:2,repeat_cashout_games:2});
  });
  await t.test('read-only job snapshot separates balance refusals from confirmed wins',async()=>{
   let summary;
   await settlementSnapshot(()=>new pg.Pool({connectionString:url.href,max:1}),env.CSA_KEY_ID,x=>summary=x);
   assert.equal(summary.event,'csa_settlement_snapshot');
   assert.equal(summary.pending,0);
   assert.equal(summary.failed,0);
   assert.equal(summary.unverified,0);
   assert.equal(summary.receipts24h.insufficient,2);
   assert.equal(summary.receipts24h.wins,5);
  });
  await t.test('a debit committed between reads on another replica permits exactly one payout',async()=>{
   const query=pool.query.bind(pool);
   let missed=false;
   pool.query=async(...args)=>{
    const result=await query(...args);
    if(args[0]?.name==='sw_credit_admission_v1'&&!missed&&args[0].values[2]==='remote'){
     missed=true;
     assert.equal(result.rowCount,0);
     assert.equal((await send('b','B','remote','debit',100)).status,'OK');
    }
    return result;
   };
   try{
    for(let i=0;i<2;i++)assert.equal((await send('b','B','remote','credit',200)).balance,1800);
    assert(missed);
   }finally{pool.query=query;}
  });
  await t.test('consecutive signed credits take one admission read and still prove every posting',async()=>{
   const query=pool.query.bind(pool),reads={};
   pool.query=(...args)=>{
    const name=args[0]?.name;
    if(name)reads[name]=(reads[name]||0)+1;
    return query(...args);
   };
   try{
    for(let n=0;n<20;n++){
     const round='series-'+n;
     assert.equal((await send('b','B',round,'debit',1)).status,'OK');
     const win=await send('b','B',round,'credit',2);
     assert.equal(win.balance,1801+n);
    }
    assert.equal(reads.sw_credit_admission_v1,20);
    assert.equal(reads.sw_credit_grant_v1||0,0);
    assert.equal(reads.sw_credit_enqueue_v1,20);
    assert.equal(reads.sw_credit_complete_v1,20);
    assert.equal(reads.sw_credit_proof_v1||0,0);
    assert.equal((await pool.query(`SELECT count(*)::int n FROM sw_csa.credit_jobs_v1
      WHERE transaction_id LIKE 'b-B-series-%' AND state='VERIFIED' AND envelope IS NULL AND lease IS NULL`)).rows[0].n,20);
    assert.equal((await send('b','B','series-19','credit',2)).balance,1820);
    assert.equal((await send('b','B','series-19','credit',200)).status,'ERROR');
   }finally{pool.query=query;}
  });
  await t.test('fresh session handles back-to-back zeros and repeated credits, including lost proof acknowledgement',async()=>{
   const game='fresh',user='b';
   sessions.bfresh=randomUUID();
   await pool.query("INSERT INTO sw_csa.play_sessions VALUES($1,$2,'b',$3,NULL,'ETB',$4,9999999999999,'active',NULL)",
    [sessions.bfresh,env.CSA_KEY_ID,player(user),game]);
   const before=await providerPostings(pool,env.CSA_KEY_ID);
   assert(before.adjacent_credited_pairs>=19);
   const query=pool.query.bind(pool);
   let dropped=false;
   pool.query=async(...args)=>{
    const result=await query(...args);
    if(!dropped&&args[0]?.name==='sw_credit_complete_v1'){
     dropped=true;throw Error('dropped after commit');
    }
    return result;
   };
   try{
    let balance=1820;
    for(const [i,payout] of [0,0,5,2,0,3,0,0].entries()){
     const round='fresh-'+i;
     assert.equal((await send(user,game,round,'debit',1)).balance,--balance);
     balance+=payout;
     for(let retry=0;retry<2;retry++)
      assert.deepEqual(await send(user,game,round,'credit',payout),{status:'OK',balance});
    }
    assert(dropped);
    const after=await providerPostings(pool,env.CSA_KEY_ID);
    assert.equal(after.adjacent_credited_pairs,before.adjacent_credited_pairs+1);
    assert.equal(after.first_observed_credited,before.first_observed_credited);
    assert.equal(after.verified,before.verified+3);
   }finally{pool.query=query;}
  });
  // Optional offline sweep over a JSON array of public catalogue IDs.
  // All signed results come from the fixture. No game is opened remotely.
  if(process.env.SW_QA_GAME_IDS)await t.test('a loss and two paid wins after one deposit and withdrawal for every supplied game ID',async()=>{
   const ids=JSON.parse(await readFile(process.env.SW_QA_GAME_IDS,'utf8'));
   assert(ids.length>0&&ids.every(id=>typeof id==='string'&&id.length>0&&id.length<=128));
   assert.equal(new Set(ids).size,ids.length);
   await pool.query(`CREATE UNIQUE INDEX fixture_title ON sw_csa.play_sessions(player_id,user_id,game_id);
    CREATE INDEX fixture_round ON sw_csa.transactions(account_id,player_id,game_id,round_id);
    CREATE INDEX fixture_reverse ON sw_csa.transactions(account_id,original_transaction_id) WHERE rollback;`);
   const grants=await pool.query(`INSERT INTO sw_csa.play_sessions
    SELECT gen_random_uuid(),$1,'a',$2,NULL,'ETB',game,9999999999999,'active',NULL
    FROM unnest($3::text[]) AS game RETURNING id,game_id`,[env.CSA_KEY_ID,player('a'),ids]);
   for(const row of grants.rows)sessions['a'+row.game_id]=row.id;
   for(let i=0;i<ids.length;i+=8){
    await Promise.all(ids.slice(i,i+8).map(async game=>{
     for(const [round,amount] of [['loss',0],['win',2],['again',1]]){
      assert.equal((await send('a',game,round,'debit',1)).status,'OK',game);
      assert.equal((await send('a',game,round,'credit',amount)).status,'OK',game);
     }
    }));
   }
   const result=await pool.query(`SELECT count(DISTINCT (game_id,round_id))::int AS paid FROM sw_csa.transactions
    WHERE round_id IN ('win','again') AND movement_type='credit' AND result_status='OK' AND amount_minor>0`);
   assert.equal(result.rows[0].paid,2*ids.length);
   assert.equal((await pool.query("SELECT balance FROM sw_rebuild.wallets WHERE id='a'")).rows[0].balance,'450');
   t.diagnostic(ids.length+' game IDs with simulated results');
  });
  await t.test('free spin, zero bet and duplicate credits follow the exact ETB account and game',async()=>{
   const sent=()=>send('a','A','free','credit',70,{reason:'free_spin'});
   assert.equal((await send('a','A','free','credit',70,{reason:'free_spin',session_id:sessions.aB})).status,'ERROR');
   assert.deepEqual(await sent(),{status:'OK',balance:520});
   assert.equal((await send('a','A','zero','debit',0)).status,'OK');
   assert.equal((await send('a','A','zero','credit',55,{reason:'studio_prize'})).balance,575);
   assert.deepEqual(await sent(),{status:'OK',balance:575});
   assert.equal((await send('a','A','denied','debit',2000)).status,'INSUFFICIENT_FUNDS');
   assert.equal((await send('a','A','denied','credit',70,{reason:'free_spin'})).status,'ERROR');
   assert.equal((await send('a','B','ended','credit',70,{reason:'free_spin'})).status,'ERROR');
   assert.equal((await pool.query("SELECT balance FROM sw_rebuild.wallets WHERE id='a'")).rows[0].balance,'575');
  });
  const legs=await pool.query('SELECT transfer_id FROM sw_rebuild.ledger GROUP BY transfer_id HAVING sum(delta)<>0 OR count(*)<>2');
  assert.equal(legs.rowCount,0);
 }finally{
  await inbox?.close();await pool.end();await writes.end();await root.query('DROP DATABASE '+db);await root.end();
 }
});
