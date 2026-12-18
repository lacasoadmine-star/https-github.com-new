import {providerDelivery} from './provider-delivery.mjs';
import {createCreditRecovery} from './credit-recovery.mjs';
import {observeWalletReleases} from './wallet-lock-admission.mjs';
import test from 'node:test';import assert from 'node:assert/strict';
import pg from 'pg';import {readFile} from 'node:fs/promises';import {createHmac} from 'node:crypto';
import {createCsaPostgresStore} from './postgres.mjs';import {createCsaWalletHandler} from './handler.mjs';
import {providerPlayerId} from './contract.mjs';import {withBalanceSnapshots} from './balance-snapshot.mjs';
import {createWalletExpressServer} from './express-server.mjs';
const connectionString=process.env.CSA_QA_DATABASE_URL||'postgres://postgres:csa-local-test-only@127.0.0.1:55432/csa_qa';
if(!/^postgres:\/\/[^@]+@(?:127\.0\.0\.1|localhost):55432\/csa_qa$/.test(connectionString))throw Error('LOCAL_DISPOSABLE_CSA_DATABASE_REQUIRED');
const pool=new pg.Pool({connectionString,max:2}),readPool=new pg.Pool({connectionString,max:8});
const key='snapshot-fixture',secret='snapshot-fixture-only',id=providerPlayerId(key,'player'),env={DATABASE_URL:connectionString,CSA_KEY_ID:key,CSA_SECRET:secret};
const store=createCsaPostgresStore({pool,accountId:key}),handler=createCsaWalletHandler({store,keyId:key,secret,origin:'https://fixture.invalid'});
let originalCalls=0;const app=withBalanceSnapshots({fetch:async request=>{originalCalls++;return await handler.handle(request)||new Response('retained');}},{pool:readPool,env});
const body=(type='balance',extra={})=>({type,player_id:id,currency:'ETB',...(type==='balance'?{}:{transaction_id:'once',amount:100}),...extra});
function signed(payload,headers={}){const raw=typeof payload==='string'?payload:JSON.stringify(payload),ts=String(Math.floor(Date.now()/1000));return new Request('https://fixture.invalid/api/csa/wallet',{method:'POST',headers:{'content-type':'application/json','X-CSA-Key-Id':key,'X-CSA-Timestamp':ts,'X-CSA-Signature':createHmac('sha256',secret).update(ts+'.'+raw).digest('hex'),...headers},body:raw});}
async function reset(){
 await pool.query(`DROP SCHEMA IF EXISTS sw_csa CASCADE;DROP SCHEMA IF EXISTS sw_rebuild CASCADE;CREATE SCHEMA sw_rebuild;
 CREATE TABLE sw_rebuild.users(id text PRIMARY KEY,role text,status text,email text,phone text,country text);
 CREATE TABLE sw_rebuild.wallets(id text PRIMARY KEY,balance bigint CHECK(balance>=0));
 CREATE TABLE sw_rebuild.sessions(token text PRIMARY KEY,user_id text,expires bigint);
 CREATE TABLE sw_rebuild.transfers(id text PRIMARY KEY,sender text,recipient text,amount bigint,kind text,actor text);
 CREATE TABLE sw_rebuild.ledger(transfer_id text,wallet_id text,delta bigint,PRIMARY KEY(transfer_id,wallet_id));
 INSERT INTO sw_rebuild.users VALUES('player','player','active',NULL,NULL,NULL),('house','system','active',NULL,NULL,NULL);
 INSERT INTO sw_rebuild.wallets VALUES('player',10000),('house',100000000);`);
 await pool.query(await readFile(new URL('./migration.sql',import.meta.url),'utf8'));
 await pool.query("INSERT INTO sw_csa.players(account_id,player_id,currency,user_id,email,phone) VALUES($1,$2,'ETB','player','fixture@example.test','+251911000000')",[key,id]);
}
await test('signed balance snapshots preserve original authorization and financial transactions',async t=>{
 try{
  await t.test('actual PostgreSQL balance reads complete while another transaction holds the house lock',async()=>{
   await reset();const locker=await pool.connect();await locker.query('BEGIN');await locker.query("SELECT id FROM sw_rebuild.wallets WHERE id='house' FOR UPDATE");
   let timer;try{const r=await Promise.race([app.fetch(signed(body())),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('BALANCE_BLOCKED_ON_HOUSE')),1000);})]);assert.deepEqual(await r.json(),{status:'OK',balance:10000});}finally{clearTimeout(timer);await locker.query('ROLLBACK');locker.release();}
  });
  await t.test('a simultaneous debit still waits for the house lock and commits both ledger legs once',async()=>{
   await reset();const locker=await pool.connect();await locker.query('BEGIN');await locker.query("SELECT id FROM sw_rebuild.wallets WHERE id='house' FOR UPDATE");let done=false;
   const debit=app.fetch(signed(body('debit'))).then(r=>{done=true;return r;});
   try{await new Promise(resolve=>setTimeout(resolve,50));assert.equal(done,false);assert.deepEqual(await(await app.fetch(signed(body()))).json(),{status:'OK',balance:10000});}finally{await locker.query('ROLLBACK');locker.release();}
   assert.deepEqual(await(await debit).json(),{status:'OK',balance:9900});assert.deepEqual(await(await app.fetch(signed(body('debit')))).json(),{status:'OK',balance:9900});
   assert.deepEqual((await pool.query('SELECT count(*)::int legs,sum(delta)::text net FROM sw_rebuild.ledger')).rows[0],{legs:2,net:'0'});
  });
  await t.test('blocked accounts, unmapped identities, forged signatures and foreign currencies keep the original refusal',async()=>{
   await reset();for(const q of [signed(body(),{'X-CSA-Signature':'0'.repeat(64)}),signed(body('balance',{player_id:'missing'})),signed(body('balance',{currency:'USD'}))])assert.deepEqual(await(await app.fetch(q)).json(),{status:'ERROR'});
   await pool.query("UPDATE sw_rebuild.users SET status='blocked' WHERE id='player'");assert.deepEqual(await(await app.fetch(signed(body()))).json(),{status:'ERROR'});
   assert.equal((await pool.query('SELECT count(*)::int n FROM sw_rebuild.ledger')).rows[0].n,0);
  });
  await t.test('raw signed bytes survive actual Express HTTP and return the same original wallet balance',async()=>{
   await reset();const server=createWalletExpressServer(app,env);await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
   try{const q=signed(' {"type":"balance", "player_id":"'+id+'", "currency":"ETB"}\n');const r=await fetch('http://127.0.0.1:'+server.address().port+'/api/csa/wallet',{method:'POST',headers:q.headers,body:await q.text()});assert.equal(r.status,200);assert.deepEqual(await r.json(),{status:'OK',balance:10000});}finally{await new Promise(resolve=>server.close(resolve));}
  });
  await t.test('unrelated routes retain the original Request, context and response',async()=>{
   const request=new Request('https://fixture.invalid/api/me'),context={fixture:true},response=new Response('original');
   const wrapped=withBalanceSnapshots({fetch(q,c){assert.equal(q,request);assert.equal(c,context);return response;}},{pool:readPool,env});assert.equal(await wrapped.fetch(request,context),response);
  });
  await t.test('a signed balance following an admitted win waits for that player only, including split awards',async()=>{
   await reset();
   const {createCallbackQueue}=await import('./callback-queue.mjs');
   const waiter=Promise.withResolvers(),movements=new pg.Pool({connectionString,max:3});
   const routed=withBalanceSnapshots({fetch:q=>handler.handle(q)},{pool:readPool,env,queue:createCallbackQueue({concurrency:1}),
    movementPool:movements,movementQueue:createCallbackQueue({concurrency:3}),walletLockAdmission:true,onWalletContention:waiter.resolve});
   const deliver=providerDelivery(routed,env),send=data=>deliver(signed(data)).then(r=>r.json());
   const other=providerPlayerId(key,'other');
   await pool.query("INSERT INTO sw_rebuild.users VALUES('other','player','active');INSERT INTO sw_rebuild.wallets VALUES('other',30000)");
   await pool.query("INSERT INTO sw_csa.players(account_id,player_id,currency,user_id,email,phone) VALUES($1,$2,'ETB','other','other@example.test','+251911000001')",[key,other]);
   const blocker=await pool.connect();
   const prize=(tx,amount)=>body('credit',{transaction_id:tx,amount,round_id:'shared',game_id:'58069'});
   let first,second,reading;
   try{
    await blocker.query("BEGIN; SELECT id FROM sw_rebuild.wallets WHERE id='player' FOR UPDATE");
    first=send(prize('a',2000000));
    await waiter.promise;
    second=send(prize('b',735));
    await new Promise(setImmediate);
    reading=send(body());
    assert.deepEqual(await send(body('balance',{player_id:other})),{status:'OK',balance:30000});
    assert.deepEqual(await send({...prize('c',50000),player_id:other}),{status:'OK',balance:80000});
   }finally{
    await blocker.query('ROLLBACK');blocker.release();
    await Promise.allSettled([first,second,reading]);await movements.end();
   }
   assert.deepEqual(await first,{status:'OK',balance:2010000});
   assert.deepEqual(await second,{status:'OK',balance:2010735});
   assert.deepEqual(await reading,{status:'OK',balance:2010735});
   assert.deepEqual((await pool.query("SELECT count(*)::int n,sum(delta)::text net FROM sw_rebuild.ledger")).rows[0],{n:6,net:'0'});
  });
  for(const loseReplies of [false,true])await t.test(loseReplies?
   '32 simultaneous HTTP 200 error replies recover only the committed award for each player':
   'one locked player, 32 other players, distinct ETB bets and wins on the same round, repeated signed deliveries',async()=>{
   await reset();
   const {createCallbackQueue}=await import('./callback-queue.mjs');
   const movementPool=new pg.Pool({connectionString,max:16});
   let partial=0,errorsInjected=0,lookups=0;
   observeWalletReleases(movementPool);
   const dedicated=new pg.Pool({connectionString,max:1,connectionTimeoutMillis:150,idleTimeoutMillis:10000,
    options:'-c default_transaction_read_only=on -c statement_timeout=150ms -c lock_timeout=100ms'});
   const recoverCredit=createCreditRecovery({accountId:key,pool:{query:q=>{lookups++;return dedicated.query(q);}}});
   const routed=withBalanceSnapshots({fetch:async q=>{
    const simulate=loseReplies&&(await q.clone().json()).type==='credit';
    const response=await handler.handle(q);
    if(!simulate)return response;
    assert.equal((await response.json()).status,'OK');errorsInjected++;
    await new Promise(resolve=>setTimeout(resolve,20));
    return Response.json({status:'ERROR'});
   }},{pool:readPool,env,movementPool,recoverCredit,queue:createCallbackQueue(),
    movementQueue:createCallbackQueue(),walletLockAdmission:true,onWalletContention:()=>partial++});
   const players=Array.from({length:32},(_,i)=>'peer'+i);
   await pool.query("INSERT INTO sw_rebuild.users SELECT x,'player','active' FROM unnest($1::text[]) x", [players]);
   await pool.query("INSERT INTO sw_rebuild.wallets SELECT x,100000 FROM unnest($1::text[]) x", [players]);
   await pool.query("INSERT INTO sw_csa.players(account_id,player_id,currency,user_id,email,phone) SELECT $1,p,'ETB',x,'test@example.test','+251911000000' FROM unnest($2::text[],$3::text[]) a(x,p)",[key,players,players.map(x=>providerPlayerId(key,x))]);
   const blocker=await pool.connect();
   const deliver=providerDelivery(routed,env);
   const send=data=>deliver(signed(data)).then(r=>r.json());
   let slow,finished=false;
   try{
    await blocker.query("BEGIN; SELECT id FROM sw_rebuild.wallets WHERE id='player' FOR UPDATE");
    slow=send(body('debit')).then(v=>{finished=true;return v;});
    const awards=[735,20000,30000,50000,150000,200000,400000,500000,2000000];
    await Promise.all(players.map(async (user,i)=>{
     const leg=(type,amount)=>body(type,{amount,transaction_id:type+user,player_id:providerPlayerId(key,user),game_id:'g',round_id:'shared'});
     assert.deepEqual(await send(leg('debit',2000)),{status:'OK',balance:98000});
     const amount=awards[i%awards.length],payout=leg('credit',amount);
     const replies=await Promise.all(Array.from({length:6},(_,timestamp)=>send({...payout,timestamp})));
     for(const reply of replies)assert.deepEqual(reply,{status:'OK',balance:98000+amount});
     assert.deepEqual(await send(body('balance',{player_id:payout.player_id})),{status:'OK',balance:98000+amount});
    }));
    assert.equal(finished,false);
    assert.equal(errorsInjected,loseReplies?32:0);
    assert.equal(lookups,errorsInjected);
    t.diagnostic('Partial lock incidents including blocked fixture: '+partial);
    assert.equal((await blocker.query('SELECT count(*)::int n FROM sw_csa.transactions')).rows[0].n,64);
    assert.deepEqual((await blocker.query('SELECT count(*)::int legs,sum(delta)::text net FROM sw_rebuild.ledger')).rows[0],{legs:128,net:'0'});
   }finally{
    await blocker.query('ROLLBACK');blocker.release();
    try{assert.deepEqual(await slow,{status:'OK',balance:9900});}finally{await Promise.all([movementPool.end(),dedicated.end()]);}
   }
  });
  await t.test('exact uncapped signed win, simultaneous parts, immutable history and bounded receipt audit',async()=>{
   await reset();
   const {auditProviderReceipts}=await import('./provider-audit.mjs');
   const {createCallbackQueue}=await import('./callback-queue.mjs');
   const routed=withBalanceSnapshots({fetch:q=>handler.handle(q)},{pool:readPool,env,
    movementPool:pool,movementQueue:createCallbackQueue(),walletLockAdmission:true});
   const deliver=providerDelivery(routed,env);
   const send=data=>deliver(signed(data)).then(r=>r.json());
   const check=async()=>{
    let event;
    await auditProviderReceipts(()=>new pg.Pool({connectionString,max:1}),key,r=>{event=r;});
    assert.equal(event.event,'csa_receipt_audit',JSON.stringify(event));return event;
   };
   const leg=(type,amount,transaction_id)=>body(type,{game_id:'g',round_id:'r',transaction_id,amount});
   assert.deepEqual(await send(leg('debit',2000,'bet')),{status:'OK',balance:8000});
   const win=leg('credit',4500001,'win-a');
   const result=await Promise.all([win,leg('credit',321,'win-b'),win].map(send));
   for(const r of result)assert.equal(r.status,'OK');
   assert.deepEqual(await send({...win,amount:10}),{status:'ERROR'});
   assert.deepEqual(await send({...win,game_id:'different'}),{status:'ERROR'});
   assert.deepEqual(await send(win),{status:'OK',balance:4508322});
   const report=await check();
   assert.equal(report.immutableGuards,3);
   assert.deepEqual(report.credit,{checked:2,inconsistent:0});
   assert.deepEqual(report.debit,{checked:1,inconsistent:0});
   for(const sql of ['UPDATE sw_csa.transactions SET amount_minor=1','DELETE FROM sw_rebuild.ledger','TRUNCATE sw_csa.ledger_entries'])
    await assert.rejects(pool.query(sql),e=>e.code==='55000');
   // Simulate an inconsistent transfer only in this disposable fixture.
   await pool.query("UPDATE sw_rebuild.transfers SET amount=1 WHERE amount=321");
   assert.deepEqual((await check()).credit,{checked:2,inconsistent:1});
  });
  assert(originalCalls>0);
 }finally{await pool.end();await readPool.end();}
});
