// Explicit opt-in, unique disposable loopback database. Never production.
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,createHmac} from 'node:crypto';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import pg from '../server/node_modules/pg/lib/index.js';
import {createCsaPostgresStore,SQL} from '../server/postgres.mjs';
import {createCsaWalletHandler} from '../server/handler.mjs';
import {createWalletExpressServer} from '../server/express-server.mjs';
import {withBalanceSnapshots} from '../server/balance-snapshot.mjs';
import {createFairBalanceQueue} from '../server/fair-balance-queue.mjs';
import {acquireWalletRows,WALLET_LOCK_SQL,observeWalletReleases} from '../server/wallet-lock-admission.mjs';
if(process.env.CSA_LOCAL_FINANCE_FIXTURES!=='1')throw Error('LOCAL_FINANCE_FIXTURE_OPT_IN_REQUIRED');
const database='csa_video_'+process.pid+'_qa';
const url='postgres://postgres:csa-local-test-only@127.0.0.1:55432/'+database;
const root=new pg.Pool({connectionString:url.replace('/'+database,'/postgres'),max:1});
await root.query('CREATE DATABASE '+database);
const admin=new pg.Pool({connectionString:url,max:2});
const evidence=[];
async function reset(){
 await admin.query(`DROP SCHEMA IF EXISTS sw_csa CASCADE;DROP SCHEMA IF EXISTS sw_rebuild CASCADE;CREATE SCHEMA sw_rebuild;
 CREATE TABLE sw_rebuild.users(id text PRIMARY KEY,role text,status text,email text,phone text,country text);
 CREATE TABLE sw_rebuild.wallets(id text PRIMARY KEY,balance bigint CHECK(balance>=0));
 CREATE TABLE sw_rebuild.transfers(id text PRIMARY KEY,sender text,recipient text,amount bigint,kind text,actor text);
 CREATE TABLE sw_rebuild.ledger(transfer_id text,wallet_id text,delta bigint,PRIMARY KEY(transfer_id,wallet_id));
 CREATE TABLE sw_rebuild.sessions(token text PRIMARY KEY,user_id text,expires bigint);
 INSERT INTO sw_rebuild.users VALUES('player-a','player','active',NULL,NULL,NULL),('player-b','player','active',NULL,NULL,NULL);
 INSERT INTO sw_rebuild.wallets VALUES('player-a',100000),('player-b',100000),('external-clearing',1000000000);`);
 await admin.query(await readFile(new URL('../server/migration.sql',import.meta.url),'utf8'));
 await admin.query("INSERT INTO sw_csa.players(account_id,player_id,currency,user_id,email,phone) VALUES('fixture','provider-a','ETB','player-a','a@example.test','+251911000001'),('fixture','provider-b','ETB','player-b','b@example.test','+251911000002')");
}
try{
 for(const admission of [false,true])await test((admission?'corrected':'baseline')+' house-first lock acquisition does not turn another Player\'s stalled wallet into a shared-house wait',async()=>{
  await reset();
  const original=new pg.Pool({connectionString:url,max:6}),balance=new pg.Pool({connectionString:url,max:2}),movement=new pg.Pool({connectionString:url,max:6,application_name:'video-movement'});
  observeWalletReleases(movement);
  const failures=[],env={DATABASE_URL:url,CSA_KEY_ID:'fixture',CSA_SECRET:'local-fixture-signature'};
  const store=createCsaPostgresStore({pool:original,accountId:'fixture',houseWalletId:'external-clearing'});
  const handler=createCsaWalletHandler({store,keyId:env.CSA_KEY_ID,secret:env.CSA_SECRET,origin:'https://fixture.invalid',onError:r=>failures.push(r.code)});
  let invoked=0,waitObserved;const waiting=new Promise(resolve=>waitObserved=resolve);
  const app=withBalanceSnapshots({fetch:async q=>{invoked++;return await handler.handle(q)||new Response(null,{status:404});}},{pool:balance,env,movementPool:movement,movementQueue:createFairBalanceQueue({concurrency:6,maxWaitMs:1000,maxPendingPerPlayer:32}),walletLockAdmission:admission,onWalletContention:()=>waitObserved()});
  const server=createWalletExpressServer(app,env);await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const endpoint='http://127.0.0.1:'+server.address().port+'/api/csa/wallet';
  const send=async(player,id,extra={})=>{const body=JSON.stringify({type:'debit',player_id:'provider-'+player,currency:'ETB',transaction_id:id,amount:100,game_id:'fixture',round_id:id,...extra}),ts=String(Math.floor(Date.now()/1000));const r=await fetch(endpoint,{method:'POST',headers:{'content-type':'application/json','x-csa-key-id':env.CSA_KEY_ID,'x-csa-timestamp':ts,'x-csa-signature':createHmac('sha256',env.CSA_SECRET).update(ts+'.'+body).digest('hex')},body});assert.equal(r.status,200);return r.json();};
  const blocker=await admin.connect();let a;
  try{
   await blocker.query('BEGIN');await blocker.query("SELECT id FROM sw_rebuild.wallets WHERE id='player-a' FOR UPDATE");
   a=send('a',randomUUID());
   if(admission)await Promise.race([waiting,new Promise((_,reject)=>setTimeout(()=>reject(Error('ADMISSION_WAIT_NOT_OBSERVED')),800))]);
   else{
    const until=performance.now()+800;let rows=[];
    while(performance.now()<until){rows=(await admin.query("SELECT query FROM pg_stat_activity WHERE datname=current_database() AND application_name='video-movement' AND wait_event_type='Lock'")).rows;if(rows.length)break;await new Promise(r=>setTimeout(r,5));}
    assert.equal(rows.length,1);assert.equal(rows[0].query,SQL.wallets);
   }
   const id=randomUUID(),start=performance.now(),b=await send('b',id),ms=Math.round(performance.now()-start);
   if(admission){assert.deepEqual(b,{status:'OK',balance:99900});assert(ms<500,'unrelated Player must not wait for the blocked wallet');}
   else{assert(['OK','ERROR'].includes(b.status));assert(ms>1000,'baseline must reproduce a shared-house wait or the second lock timeout');}
   await blocker.query('ROLLBACK');const result=await a;assert.equal(result.status,admission?'OK':'ERROR');
   assert.equal(invoked,2,'no signed monetary request was automatically retried');
   // The broken baseline can time out both callbacks at the same lock deadline.
   // Only this explicit fixture replay happens after the blocker is released.
   const recovered={status:'OK',balance:99900};assert.deepEqual(await send('b',id),recovered);assert.deepEqual(await send('b',id),recovered);
   assert.equal((await admin.query('SELECT sum(delta)::text net FROM sw_rebuild.ledger')).rows[0].net,'0');
   assert.equal((await admin.query('SELECT count(*)::int n FROM sw_csa.transactions')).rows[0].n,admission?2:1);
   if(admission){
    const win=randomUUID();assert.deepEqual(await send('b',win,{type:'credit',amount:500,reason:'win',round_id:id}),{status:'OK',balance:100400});
    const refund=randomUUID(),extra={type:'credit',rollback:true,reason:'rollback',original_transaction_id:id,round_id:id};
    assert.deepEqual(await send('b',refund,extra),{status:'OK',balance:100500});assert.deepEqual(await send('b',refund,extra),{status:'OK',balance:100500});
    assert.deepEqual(await send('b',id),{status:'OK',balance:100500});assert.deepEqual(await send('b',id,{amount:101}),{status:'ERROR'});
    assert.equal((await admin.query('SELECT count(*)::int n FROM sw_csa.transactions')).rows[0].n,4);assert.equal((await admin.query('SELECT sum(delta)::text net FROM sw_rebuild.ledger')).rows[0].net,'0');
   }
   const wallets=(await admin.query('SELECT id,balance FROM sw_rebuild.wallets')).rows;assert.equal(wallets.reduce((n,w)=>n+BigInt(w.balance),0n),1000200000n);
   evidence.push({admission,otherPlayerMs:ms,otherPlayerStatus:b.status,blockedPlayerStatus:result.status,originalHandlerCallsBeforeExplicitReplay:2,ledgerNet:'0',failureCodes:failures});
  }finally{await blocker.query('ROLLBACK').catch(()=>{});blocker.release();await a?.catch(()=>{});await new Promise(r=>server.close(r));await original.end();await balance.end();await movement.end();}
 });
 await test('admission retains both original row locks through the outer transaction and preserves missing-wallet rejection',async()=>{
  await reset();const a=await admin.connect(),b=await admin.connect();
  try{
   await a.query('BEGIN');const result=await acquireWalletRows(a,pg.Client.prototype.query,WALLET_LOCK_SQL,[[['player-a','external-clearing']]]);assert.equal(result.rowCount,2);
   await b.query('BEGIN');await assert.rejects(b.query("SELECT id FROM sw_rebuild.wallets WHERE id='external-clearing' FOR UPDATE NOWAIT"),e=>e.code==='55P03');await b.query('ROLLBACK');await a.query('ROLLBACK');
   await a.query('BEGIN');const missing=await acquireWalletRows(a,pg.Client.prototype.query,WALLET_LOCK_SQL,[[['missing-wallet','external-clearing']]]);assert.equal(missing.rowCount,1);
   await b.query('BEGIN');await b.query("SELECT id FROM sw_rebuild.wallets WHERE id='external-clearing' FOR UPDATE NOWAIT");await b.query('ROLLBACK');await a.query('ROLLBACK');
  }finally{await a.query('ROLLBACK').catch(()=>{});await b.query('ROLLBACK').catch(()=>{});a.release();b.release();}
 });
 await test('consecutive 4 ETB spins survive a transient wallet lock and another Player continues independently',async()=>{
  await reset();
  const original=new pg.Pool({connectionString:url,max:6}),balance=new pg.Pool({connectionString:url,max:2}),movement=new pg.Pool({connectionString:url,max:6});
  observeWalletReleases(movement);
  const env={DATABASE_URL:url,CSA_KEY_ID:'fixture',CSA_SECRET:'consecutive-spin-local-signature'};
  const store=createCsaPostgresStore({pool:original,accountId:env.CSA_KEY_ID,houseWalletId:'external-clearing'});
  const errors=[],handler=createCsaWalletHandler({store,keyId:env.CSA_KEY_ID,secret:env.CSA_SECRET,origin:'https://fixture.invalid',onError:r=>errors.push(r.code)});
  let ready;
  const waiting=new Promise(resolve=>{ready=resolve;});
  const queue=createFairBalanceQueue({concurrency:6,maxWaitMs:2200,maxPendingPerPlayer:3});
  let handlerCalls=0;
  const app=withBalanceSnapshots({fetch:async request=>{handlerCalls++;return handler.handle(request);}},{pool:balance,env,movementPool:movement,
   movementQueue:queue,walletLockAdmission:true,onWalletContention:ready});
  const server=createWalletExpressServer(app,env);
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const endpoint='http://127.0.0.1:'+server.address().port+'/api/csa/wallet';
  async function send(player,id,extra={}){
   const body=JSON.stringify({type:'debit',player_id:'provider-'+player,currency:'ETB',transaction_id:id,amount:400,game_id:player==='a'?'fixture-multihot5':'fixture-other-studio',round_id:id,...extra});
   const ts=String(Math.floor(Date.now()/1000));
   const reply=await fetch(endpoint,{method:'POST',headers:{'content-type':'application/json','x-csa-key-id':env.CSA_KEY_ID,'x-csa-timestamp':ts,'x-csa-signature':createHmac('sha256',env.CSA_SECRET).update(ts+'.'+body).digest('hex')},body});
   assert.equal(reply.status,200);
   return reply.json();
  }
  const blocker=await admin.connect(),a1=randomUUID(),a2=randomUUID(),work=[];
  let inFlight;
  try{
   await blocker.query('BEGIN');await blocker.query("SELECT id FROM sw_rebuild.wallets WHERE id='player-a' FOR UPDATE");
   work.push(send('a',a1));
   await Promise.race([waiting,new Promise((_,reject)=>setTimeout(()=>reject(Error('ADMISSION_WAIT_NOT_OBSERVED')),800))]);
   work.push(send('a',a2));
   work.push(...Array.from({length:24},()=>send('a',a1)));
   inFlight=(async()=>{await new Promise(resolve=>setTimeout(resolve,1850));await blocker.query('COMMIT');})();
   const start=performance.now();
   for(let i=1;i<=20;i++)assert.deepEqual(await send('b',randomUUID()),{status:'OK',balance:100000-400*i});
   assert(performance.now()-start<1500,'the other game must finish while the first wallet remains locked');
   assert.deepEqual(await Promise.all(work),[{status:'OK',balance:99600},{status:'OK',balance:99200},...Array(24).fill({status:'OK',balance:99600})]);
   assert.equal(handlerCalls,22,"the 24 duplicate deliveries must share the original handler call");assert.equal(queue.stats().rejected,0);
   assert.deepEqual(await send('a',a1),{status:'OK',balance:99200});
   assert.deepEqual(await send('a',a2),{status:'OK',balance:99200});
   assert.deepEqual(await send('a',randomUUID(),{amount:100000}),{status:'INSUFFICIENT_FUNDS',balance:99200});
   const accounting=(await admin.query('SELECT (SELECT count(*)::int FROM sw_rebuild.transfers) AS transfers,count(*)::int AS legs,sum(delta)::int AS net FROM sw_rebuild.ledger')).rows[0];
   assert.deepEqual(accounting,{transfers:22,legs:44,net:0});
   assert.deepEqual(errors,[]);
  }finally{await inFlight?.catch(()=>{});await blocker.query('ROLLBACK').catch(()=>{});blocker.release();await Promise.allSettled(work);await new Promise(resolve=>server.close(resolve));await Promise.all([original.end(),balance.end(),movement.end()]);}
 });
 await mkdir(new URL('./evidence/',import.meta.url),{recursive:true});await writeFile(new URL('./evidence/wallet-contention.json',import.meta.url),JSON.stringify({scope:'Actual Express/PostgreSQL on unique opted-in loopback fixtures',evidence,productionFinancialWrites:0},null,2)+'\n');
}finally{await admin.end();await root.query('DROP DATABASE '+database);await root.end();}
