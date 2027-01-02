import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac,randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import pg from 'pg';
import {providerPlayerId} from './contract.mjs';
import {createCsaPostgresStore} from './postgres.mjs';
import {createCsaWalletHandler} from './handler.mjs';
import {withBalanceSnapshots} from './balance-snapshot.mjs';
import {createCallbackQueue} from './callback-queue.mjs';
import {observeWalletReleases} from './wallet-lock-admission.mjs';
import {createCreditInbox} from './credit-inbox.mjs';
import {providerDelivery} from './provider-delivery.mjs';
import {assertCreditGrant,settlementContext} from './credit-context.mjs';
import {readOwnerReport} from './owner-reports.mjs';

test('Durable signed credit, restart and ledger proof against disposable PostgreSQL',async t=>{
 const url=new URL('postgres://postgres:csa-local-test-only@127.0.0.1:55432/csa_qa');
 const root=new pg.Pool({connectionString:url.href,max:1}),db='credit_inbox_'+randomUUID().replaceAll('-','');
 await root.query('CREATE DATABASE '+db);url.pathname='/'+db;
 const env={DATABASE_URL:url.href,CSA_KEY_ID:'fixture-only',CSA_SECRET:'test-only-inbox'};
 const pool=new pg.Pool({connectionString:url.href,max:8}),writes=new pg.Pool({connectionString:url.href,max:4});
 const player=providerPlayerId(env.CSA_KEY_ID,'player'),grant=randomUUID();observeWalletReleases(writes);
 let inbox;
 try{
  await pool.query(await readFile(new URL('./schema.sql',import.meta.url),'utf8'));
  await pool.query(`INSERT INTO sw_rebuild.users(id,role,status) VALUES('player','player','active'),('house','system','active'),('agent','agent','active'),('sub','agent','active'),('escrow','system','active');
   INSERT INTO sw_rebuild.wallets VALUES ('player',1000),('house',100000),('agent',0),('sub',0),('escrow',0);
   CREATE TABLE sw_csa.play_sessions(id uuid PRIMARY KEY,account_id text,user_id text,player_id text,currency text,game_id text,expires bigint,state text);
   ALTER TABLE sw_csa.transactions ADD COLUMN play_session_id uuid DEFAULT '${grant}';`);
  await pool.query("INSERT INTO sw_csa.players(account_id,player_id,currency,user_id,email,phone) VALUES($1,$2,'ETB','player','a@example.test','+251911000001')",[env.CSA_KEY_ID,player]);
  await pool.query("INSERT INTO sw_csa.play_sessions VALUES($1,$2,'player',$3,'ETB','game',9999999999999,'active')",[grant,env.CSA_KEY_ID,player]);
  const store=createCsaPostgresStore({pool,accountId:env.CSA_KEY_ID});
  const handler=createCsaWalletHandler({store,keyId:env.CSA_KEY_ID,secret:env.CSA_SECRET});
  let fake=false,drop=false,offset=0;
  const app=withBalanceSnapshots({fetch:async req=>{
   const current=settlementContext.getStore();
   if(current){assertCreditGrant(grant,'player',current);assert.throws(()=>assertCreditGrant(randomUUID(),'player',current));}
   if(fake)return Response.json({status:'OK',balance:987654});
   const r=await handler.handle(req);if(drop)throw Error('lost');return r;
  }},{env,pool,movementPool:writes,movementQueue:createCallbackQueue(),walletLockAdmission:true});
  let deliver;
  async function boot(automatic=false){
   await inbox?.close();inbox=await createCreditInbox({pool,env,application:app,now:()=>Date.now()+offset,automatic});
   deliver=providerDelivery({...app,creditInbox:inbox},env);
  }
  await boot();
  const message={type:'credit',currency:'ETB',player_id:player,amount:500,transaction_id:'one',game_id:'game',round_id:'round'};
  const send=async(v={},sig=true,ts=String(Math.floor(Date.now()/1000)),key)=>{
   const p={...message,...v},raw=JSON.stringify(p),headers={'content-type':'application/json','x-csa-key-id':env.CSA_KEY_ID,
    'x-csa-timestamp':ts,'x-csa-signature':sig?createHmac('sha256',env.CSA_SECRET).update(ts+'.'+raw).digest('hex'):'0'.repeat(64),'idempotency-key':key||p.transaction_id};
   return (await deliver(new Request('https://fixture.invalid/api/csa/'+(p.type==='settlement_status'?'settlement-status':'wallet'),{method:'POST',headers,body:raw}))).json();
  };
  await store.apply({...message,type:'debit',transaction_id:'bet',amount:100});
  await t.test('bad signature, stale nonce, wrong owner, game, grant, key or round never enter the queue',async()=>{
   assert.equal((await send({},false)).status,'ERROR');
   assert.equal((await send({},true,'123456')).status,'ERROR');
   assert.equal((await send({},true,undefined,'other')).status,'ERROR');
   for(const v of [{player_id:'other'},{round_id:'other'},{game_id:'else'},{session_id:randomUUID()}])assert.equal((await send(v)).status,'ERROR');
   assert.equal((await pool.query('SELECT count(*) AS n FROM sw_csa.credit_jobs_v1')).rows[0].n,'0');
  });
  await t.test('fake success never confirmed, restart verifies during minute 60, poll confirms original and CSA replay reads the current wallet',async()=>{
   fake=true;
   assert.deepEqual(await send(),{status:'PENDING'});
   assert.deepEqual(await send({type:'settlement_status'}),{status:'PENDING'});
   assert.equal((await send({amount:501})).status,'ERROR');
   assert.equal((await pool.query("SELECT balance FROM sw_rebuild.wallets WHERE id='player'")).rows[0].balance,'900');
   fake=false;drop=true;offset=3598000;await boot();await inbox.drain();offset=0;drop=false;
   const expected={status:'OK',balance:1400};
   assert.deepEqual(await send({type:'settlement_status'}),{status:'VERIFIED',result:expected});
   await store.apply({...message,type:'debit',transaction_id:'bet-2',amount:100});
   assert.deepEqual(await send(),{status:'OK',balance:1300});
   assert.deepEqual(await send({type:'settlement_status'}),{status:'VERIFIED',result:expected});
   assert.deepEqual(await send({session_id:randomUUID()}),{status:'ERROR'});
   assert.equal((await pool.query("SELECT balance FROM sw_rebuild.wallets WHERE id='player'")).rows[0].balance,'1300');
  });
  await t.test('one durable, atomic award on 100 duplicates and a real busy account',async()=>{
   const held=await pool.connect();
   try{
    await held.query("BEGIN;SELECT * FROM sw_rebuild.wallets WHERE id='player' FOR UPDATE");
    const requests=await Promise.all(Array.from({length:100},()=>send({transaction_id:'two'})));
    assert(requests.every(v=>v.status==='PENDING'));
    assert.equal((await pool.query("SELECT count(*) n FROM pg_stat_activity WHERE datname=current_database() AND wait_event_type='Lock'")).rows[0].n,'0');
   }finally{await held.query('ROLLBACK');held.release();}
   offset=15000;await Promise.all([inbox.drain(),inbox.drain()]);offset=0;
   assert.deepEqual(await send({transaction_id:'two'}),{status:'OK',balance:1800});
   assert.deepEqual((await pool.query("SELECT count(*)::int n,sum(delta)::text net FROM sw_rebuild.ledger")).rows[0],{n:8,net:'0'});
  });
  await t.test('past-window and tampered jobs cannot create funds',async()=>{
   fake=true;await send({transaction_id:'exp'});await send({transaction_id:'bad'});
   await pool.query("UPDATE sw_csa.credit_jobs_v1 SET envelope=decode('00','hex') WHERE transaction_id='bad'");
   fake=false;offset=3601000;await inbox.drain();offset=0;
   for(const id of ['bad','exp'])assert.equal((await send({type:'settlement_status',transaction_id:id})).status,'UNVERIFIED');
   assert.equal((await pool.query('SELECT count(*) n FROM sw_csa.transactions')).rows[0].n,'4');
  });
  await t.test('User Transactions separates staff funding and ignores holds, cancelled payouts, wagers and wins',async()=>{
   await pool.query(`ALTER TABLE sw_rebuild.transfers ADD COLUMN notes text;
    ALTER TABLE sw_rebuild.users ADD COLUMN public_id bigint;
    INSERT INTO sw_rebuild.transfers(id,sender,recipient,actor,amount,kind)VALUES
     ('fund','agent','sub','agent',50000,'agent_transfer'),('cash','sub','player','sub',2000,'agent_transfer'),
     ('payout','escrow','agent','agent',800,'agent_cash_withdrawal'),('take','player','agent','agent',300,'agent_withdrawal'),
     ('hold:xx','player','escrow','player',666,'withdrawal_hold'),('refund','escrow','player','agent',666,'withdrawal_refund')`);
   const out=await readOwnerReport(pool,new URL('https://test.invalid/api/owner/transactions'),Date.now()+10);
   assert.equal(out.totals.deposit_amount,'2000');assert.equal(out.totals.withdrawal_amount,'1100');
   assert.equal(out.totals.staff_funding_amount,'50000');assert.equal(out.rows.find(r=>r.id==='fund').transfer_class,'staff_funding');
  });
  await t.test('live-mode delivery waits for durable proof and wakes all matching requests once',async()=>{
   await boot(true);
   fake=true;
   const key='recovered-after-wait';
   let completed=0;
   const callers=Array.from({length:4},()=>send({transaction_id:key}).then(v=>{completed++;return v;}));
   await new Promise(resolve=>setTimeout(resolve,650));
   assert.equal(completed,0);
   assert.equal((await send({transaction_id:key,amount:501})).status,'ERROR');
   assert.equal((await send({type:'settlement_status',transaction_id:key})).status,'PENDING');
   fake=false;
   const replies=await Promise.all(callers);
   assert(replies.every(r=>r.status==='OK'&&r.balance===2300));
   assert.equal((await pool.query('SELECT count(*)::int AS n FROM sw_csa.transactions WHERE transaction_id=$1',[key])).rows[0].n,1);
  });
  await t.test('an exact paid round becoming visible after 100 ms still settles only once',async()=>{
   const credit={transaction_id:'slow-credit',round_id:'slow-round',amount:200};
   const original=send(credit);
   await new Promise(resolve=>setTimeout(resolve,210));
   await store.apply({...message,round_id:credit.round_id,type:'debit',transaction_id:'slow-debit',amount:100});
   assert.equal((await original).status,'OK');
   assert.equal((await send(credit)).status,'OK');
   assert.equal((await pool.query("SELECT count(*)::int AS n FROM sw_csa.transactions WHERE transaction_id='slow-credit'")).rows[0].n,1);
  });
  await t.test('credit first with 800ms delayed debit wakes on commit and never double posts',async()=>{
   const award={transaction_id:'credit-first',round_id:'out-of-order',amount:71};
   const replies=[send(award),send(award),send(award)];
   await new Promise(resolve=>setTimeout(resolve,800));
   assert.equal((await pool.query("SELECT count(*)::int AS n FROM sw_csa.credit_jobs_v1 WHERE transaction_id='credit-first'")).rows[0].n,0);
   const before=Number((await pool.query("SELECT balance FROM sw_rebuild.wallets WHERE id='player'")).rows[0].balance);
   const stake=await send({type:'debit',transaction_id:'late-stake',round_id:award.round_id,amount:100});
   assert.equal(stake.status,'OK');
   for(const r of await Promise.all(replies))assert.deepEqual(r,{status:'OK',balance:before-29});
   assert.equal((await pool.query("SELECT count(*)::int AS n FROM sw_csa.transactions WHERE transaction_id='credit-first'")).rows[0].n,1);
   assert.equal((await pool.query("SELECT sum(delta)::int AS n FROM sw_rebuild.ledger")).rows[0].n,0);
  });
  await t.test('late debit on another replica requires a matching non-reversed receipt',async()=>{
   const award={transaction_id:'remote-win',round_id:'remote-round',amount:81};
   const result=send(award);
   await new Promise(resolve=>setTimeout(resolve,1170));
   await store.apply({...message,round_id:award.round_id,type:'debit',transaction_id:'remote-bet',amount:100});
   assert.equal((await result).status,'OK');
   assert.equal((await send(award)).status,'OK');
   assert.equal((await pool.query("SELECT count(*)::int AS n FROM sw_csa.transactions WHERE transaction_id='remote-win'")).rows[0].n,1);
  });
 }finally{await inbox?.close();await pool.end();await writes.end();await root.query('DROP DATABASE '+db);await root.end();}
});
