import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac,randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {setTimeout as pause} from 'node:timers/promises';
import pg from 'pg';
import {createCsaPostgresStore} from './postgres.mjs';
import {createCsaWalletHandler} from './handler.mjs';
import {withBalanceSnapshots} from './balance-snapshot.mjs';
import {createCallbackQueue} from './callback-queue.mjs';
import {acquireWalletRows,WALLET_LOCK_SQL,observeWalletReleases} from './wallet-lock-admission.mjs';

test('expired pre-money budget still probes free rows once, without running any financial work',async()=>{
 const calls=[],client={};
 const query=async function(sql,args){
  assert.equal(this,client);calls.push(sql);
  if(sql.endsWith('SKIP LOCKED'))return{rowCount:2,rows:[{id:'house',balance:'100000'},{id:'player',balance:'10000'}]};
  return{rowCount:0,rows:[]};
 };
 const result=await acquireWalletRows(client,query,WALLET_LOCK_SQL,[[['player','house']]],{deadlineAt:5,now:()=>10});
 assert.equal(result.rowCount,2);
 assert.deepEqual(calls,['SAVEPOINT sw_csa_wallet_admission_v1',WALLET_LOCK_SQL+' SKIP LOCKED','RELEASE SAVEPOINT sw_csa_wallet_admission_v1']);
});

test('expired budget never waits on a genuinely busy row and releases its partial locks',async()=>{
 const calls=[];
 const query=async(sql)=>{calls.push(sql);return sql.includes('count(*)')?{rows:[{count:2}]}:{rowCount:sql.endsWith('SKIP LOCKED')?1:0,rows:[]};};
 await assert.rejects(acquireWalletRows({},query,WALLET_LOCK_SQL,[[['player','house']]],{deadlineAt:5,now:()=>10,sleep:()=>{throw Error('MUST_NOT_WAIT');}}),e=>e.code==='55P03');
 assert(calls.includes('ROLLBACK TO SAVEPOINT sw_csa_wallet_admission_v1'));
 assert.equal(calls.filter(s=>s.endsWith('SKIP LOCKED')).length,1);
 assert.equal(calls.at(-1),'RELEASE SAVEPOINT sw_csa_wallet_admission_v1');
});

const base=process.env.CSA_QA_DATABASE_URL||'postgres://postgres:csa-local-test-only@127.0.0.1:55432/csa_qa';
test('real queued HTTP callback succeeds below eight seconds after its 6.5-second admission budget has elapsed',async()=>{
 if(!/^postgres:\/\/[^@]+@(?:127\.0\.0\.1|localhost):55432\/csa_qa$/.test(base))throw Error('LOCAL_DISPOSABLE_DATABASE_REQUIRED');
 const root=new pg.Pool({connectionString:base,max:1}),db='callback_admit_'+randomUUID().replaceAll('-','');
 await root.query('CREATE DATABASE '+db);
 const url=new URL(base);url.pathname='/'+db;
 const original=new pg.Pool({connectionString:url.href,max:1}),reads=new pg.Pool({connectionString:url.href,max:1}),movements=new pg.Pool({connectionString:url.href,max:1});
 const queue=createCallbackQueue({concurrency:1}),env={DATABASE_URL:url.href,CSA_KEY_ID:'admission-fixture',CSA_SECRET:'isolated-admission-fixture'};
 let release,server;
 const held=queue.run('earlier-player',()=>new Promise(resolve=>{release=resolve;}));
 try{
  await original.query(await readFile(new URL('./schema.sql',import.meta.url),'utf8'));
  await original.query("INSERT INTO sw_rebuild.users(id,role,status)VALUES('player','player','active'),('house','system','active');INSERT INTO sw_rebuild.wallets(id,balance)VALUES('player',100000),('house',100000000);INSERT INTO sw_csa.players(account_id,player_id,currency,user_id,email,phone)VALUES('admission-fixture','p-1042','ETB','player','fixture@example.test','+251911000001')");
  const store=createCsaPostgresStore({pool:original,accountId:env.CSA_KEY_ID}),handler=createCsaWalletHandler({store,keyId:env.CSA_KEY_ID,secret:env.CSA_SECRET});
  let invoked=0;
  const app=withBalanceSnapshots({fetch:r=>{invoked++;return handler.handle(r);}},{pool:reads,env,movementPool:movements,movementQueue:queue,walletLockAdmission:true});
  const {createWalletExpressServer}=await import('./express-server.mjs');server=createWalletExpressServer(app,env);
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const raw=JSON.stringify({type:'debit',transaction_id:'delayed-once',player_id:'p-1042',currency:'ETB',amount:2000,reason:'bet',rollback:false,round_id:'r-555',game_id:'fixture-game'}),ts=String(Math.floor(Date.now()/1000)),started=performance.now();
  const work=fetch('http://127.0.0.1:'+server.address().port+'/api/csa/wallet',{method:'POST',headers:{'content-type':'application/json','x-csa-key-id':env.CSA_KEY_ID,'x-csa-timestamp':ts,'x-csa-signature':createHmac('sha256',env.CSA_SECRET).update(ts+'.'+raw).digest('hex')},body:raw});
  await pause(6700);release();await held;
  const response=await work;assert.equal(response.status,200);assert.deepEqual(await response.json(),{status:'OK',balance:98000});
  const ms=Math.round(performance.now()-started);assert(ms<8000);assert.equal(invoked,1);
  assert.deepEqual((await original.query('SELECT count(*)::int legs,sum(delta)::text net FROM sw_rebuild.ledger')).rows[0],{legs:2,net:'0'});
  console.info(JSON.stringify({event:'callback_queued_after_budget_verified',waitMs:6700,responseMs:ms,handlerCalls:invoked,ledgerLegs:2,ledgerNet:'0',productionFinancialWrites:0}));
 }finally{
  release?.();await held;await new Promise(resolve=>server?server.close(resolve):resolve());
  await Promise.all([original.end(),reads.end(),movements.end()]);await root.query('DROP DATABASE '+db);await root.end();
 }
});

test('release wakes just the oldest matching contender and always rechecks PostgreSQL',async()=>{
 const {createWalletWakeups}=await import('./wallet-lock-admission.mjs');
 const signals=createWalletWakeups(),held=['house','player-a'],order=[];
 signals.acquired(held);
 assert.deepEqual(signals.busy(['player-b','house']),['house']);
 const wait=(id,label)=>signals.wait([id],2000).then(()=>order.push(label));
 const other=wait('player-z','z'),first=wait('house','b'),second=wait('house','c');
 signals.released(held);await first;
 assert.deepEqual(order,['b']);assert.deepEqual(signals.busy(held),[]);
 signals.released(['house']);signals.released(['player-z']);await Promise.all([other,second]);
 assert.deepEqual(order,['b','c','z']);
 await signals.wait(['house'],1);
 const check=wait('house','d');signals.released(['house']);await check;
 assert.deepEqual(order,['b','c','z','d']);
});

test('signed late credit survives a busy player, queue delay and repeated delivery with one posted transfer',async()=>{
 if(!/^postgres:\/\/[^@]+@(?:127\.0\.0\.1|localhost):55432\/csa_qa$/.test(base))throw Error('LOCAL_DISPOSABLE_DATABASE_REQUIRED');
 const root=new pg.Pool({connectionString:base,max:1}),db='late_credit_'+randomUUID().replaceAll('-','');
 await root.query('CREATE DATABASE '+db);
 const url=new URL(base);url.pathname='/'+db;
 const connectionString=url.href;
 const pool=new pg.Pool({connectionString,max:3}),retiredPool=new pg.Pool({connectionString,max:2});
 const env={DATABASE_URL:connectionString,CSA_KEY_ID:'late-qa',CSA_SECRET:'isolated-late-fixture'};
 observeWalletReleases(pool,retiredPool);
 const retiredQueue=createCallbackQueue({concurrency:2});
 let blocker,release,started=0,joined=0;
 try{
  await pool.query(await readFile(new URL('./schema.sql',import.meta.url),'utf8'));
  await pool.query("INSERT INTO sw_rebuild.users(id,role,status)VALUES('late','player','active'),('house','system','active');INSERT INTO sw_rebuild.wallets(id,balance)VALUES('late',500),('house',100000000);INSERT INTO sw_csa.players(account_id,player_id,currency,user_id,email,phone)VALUES('late-qa','nw_s_late','ETB','late','fixture@example.test','+251911000001')");
  const store=createCsaPostgresStore({pool,accountId:env.CSA_KEY_ID});
  const handler=createCsaWalletHandler({store,keyId:env.CSA_KEY_ID,secret:env.CSA_SECRET});
  const app=withBalanceSnapshots({fetch:r=>{started++;return handler.handle(r);}},{pool,env,movementPool:pool,
   movementQueue:createCallbackQueue(),walletLockAdmission:true,retiredPool,retiredQueue,
   resolveAffinity:async()=>({ended:true,key:'late'}),onMovementJoined:()=>joined++});
  const deliver=async()=>{
   const raw=JSON.stringify({type:'credit',transaction_id:'late-official',player_id:'nw_s_late',currency:'ETB',amount:8701,round_id:'late-round',game_id:'title-b'});
   const ts=String(Math.floor(Date.now()/1000));
   return (await app.fetch(new Request('https://fixture.invalid/api/csa/wallet',{method:'POST',body:raw,
    headers:{'content-type':'application/json','x-csa-key-id':env.CSA_KEY_ID,'x-csa-timestamp':ts,'x-csa-signature':createHmac('sha256',env.CSA_SECRET).update(ts+'.'+raw).digest('hex')}}))).json();
  };
  blocker=await pool.connect();
  await blocker.query("BEGIN; SELECT id FROM sw_rebuild.wallets WHERE id='late' FOR UPDATE");
  const held=retiredQueue.run('late',()=>new Promise(resolve=>{release=resolve;}));
  const credits=Promise.all([deliver(),deliver(),deliver()]);
  await pause(1100);assert.equal(started,0);release();await held;
  await pause(1800);assert.equal(started,1);
  await blocker.query('ROLLBACK');blocker.release();blocker=null;
  for(const reply of await credits)assert.deepEqual(reply,{status:'OK',balance:9201});
  assert.equal(joined,2);assert.equal(started,1);
  assert.deepEqual(await deliver(),{status:'OK',balance:9201});
  assert.equal((await pool.query('SELECT count(*)::int n FROM sw_csa.transactions')).rows[0].n,1);
  assert.deepEqual((await pool.query('SELECT count(*)::int legs,sum(delta)::text net FROM sw_rebuild.ledger')).rows[0],{legs:2,net:'0'});
 }finally{
  release?.();blocker?.release(true);
  await Promise.all([pool.end(),retiredPool.end()]);await root.query('DROP DATABASE '+db);await root.end();
 }
});

test('credit timing counts each over-one-second callback and resets each interval',async()=>{
 const {createWalletCallbackTiming}=await import('./wallet-callback-timing.mjs');
 const logs=[],timing=createWalletCallbackTiming({log:item=>logs.push(item)});
 for(const ms of [12,999,1000,1000.1,5001])timing.observe('credit',ms);
 timing.flush();timing.observe('credit',5);timing.flush();
 assert.deepEqual(logs.map(x=>[x.kind,x.count,x.overOneSecond]),[['credit',5,2],['credit',1,0]]);
});
