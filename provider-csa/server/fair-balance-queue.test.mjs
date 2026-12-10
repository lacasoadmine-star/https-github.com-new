import test from 'node:test';import assert from 'node:assert/strict';import {createHmac} from 'node:crypto';
import {createFairBalanceQueue} from './fair-balance-queue.mjs';import {withBalanceSnapshots} from './balance-snapshot.mjs';import {warmBalancePool} from './warm-balance-pool.mjs';
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return{promise,resolve};};
test('a busy Player gets one lane and cannot jump ahead of a different Player; errors release the slot',async()=>{
 const queue=createFairBalanceQueue({concurrency:1}),hold=deferred(),order=[];
 const a=queue.run('a',async()=>{order.push('a1');await hold.promise;});
 const again=queue.run('a',()=>order.push('a2')),b=queue.run('b',()=>order.push('b'));
 await Promise.resolve();hold.resolve();await Promise.all([a,again,b]);assert.deepEqual(order,['a1','b','a2']);
 await assert.rejects(queue.run('bad',()=>{throw Error('fixture');}),/fixture/);assert.equal(await queue.run('other',()=>7),7);
});
test('queue waits and per-Player/global pending work have finite limits without cancelling another Player',async()=>{
 const queue=createFairBalanceQueue({concurrency:1,maxPending:2,maxPendingPerPlayer:1,maxWaitMs:30}),hold=deferred();
 const active=queue.run('a',()=>hold.promise),waiting=queue.run('a',()=>assert.fail('expired work ran'));
 await assert.rejects(queue.run('a',()=>{}),/BALANCE_QUEUE_FULL/);
 const expired=assert.rejects(waiting,/BALANCE_QUEUE_TIMEOUT/);await new Promise(r=>setTimeout(r,45));await expired;hold.resolve();await active;
 assert.equal(await queue.run('b',()=>9),9);assert.equal(queue.stats().timedOut,1);
});
const env={DATABASE_URL:'postgres://fixture@127.0.0.1:55432/csa_qa',CSA_KEY_ID:'fixture',CSA_SECRET:'fixture-only'},pool={connect(){throw Error('fixture delegates no SQL');}};
function signed(raw,signature){const ts=String(Math.floor(Date.now()/1000));return new Request('https://fixture.invalid/api/csa/wallet',{method:'POST',headers:{'content-type':'application/json','X-CSA-Key-Id':env.CSA_KEY_ID,'X-CSA-Timestamp':ts,'X-CSA-Signature':signature||createHmac('sha256',env.CSA_SECRET).update(ts+'.'+raw).digest('hex')},body:raw});}
test('concurrent authenticated identical balance reads coalesce only in flight; Player balances never mix',async()=>{
 const hold=deferred();let calls=0;
 const app=withBalanceSnapshots({async fetch(q){calls++;const m=await q.json();await hold.promise;return Response.json({status:'OK',balance:m.player_id==='a'?123:789});}},{pool,env,queue:createFairBalanceQueue({concurrency:2})});
 const requests=[...Array.from({length:20},()=>app.fetch(signed('{"type":"balance","player_id":"a","currency":"ETB"}'))),app.fetch(signed('{"type":"balance","player_id":"b","currency":"ETB"}'))];
 await new Promise(r=>setTimeout(r,20));assert.equal(calls,2);hold.resolve();const results=await Promise.all(requests.map(async p=>(await(await p).json()).balance));assert.deepEqual(results,[...Array(20).fill(123),789]);
 assert.equal((await(await app.fetch(signed('{"type":"balance","player_id":"a","currency":"ETB"}'))).json()).balance,123);assert.equal(calls,3);
});
test('a balance read after a settled movement cannot reuse an older running snapshot',async()=>{
 const started=deferred(),finish=deferred();
 let amount=100, reads=0;
 const app=withBalanceSnapshots({async fetch(){
  const observed=amount;
  if(++reads===1){started.resolve();await finish.promise;}
  return Response.json({status:'OK',balance:observed});
 }},{pool,env,queue:createFairBalanceQueue({concurrency:2})});
 const payload='{"type":"balance","player_id":"a","currency":"ETB"}';
 const first=app.fetch(signed(payload));
 await started.promise;
 amount=150;
 const second=app.fetch(signed(payload));
 await new Promise(resolve=>setImmediate(resolve));
 finish.resolve();
 assert.equal((await (await first).json()).balance,100);
 assert.equal((await (await second).json()).balance,150);
});
test('movement, malformed and forged callbacks keep exact signed bytes and never enter the balance queue',async()=>{
 const seen=[],app=withBalanceSnapshots({async fetch(q){seen.push(await q.text());return Response.json({status:'ERROR'});}},{pool,env,queue:{run(){assert.fail('non-balance queued');}}});
 const raw=' {"type":"debit", "transaction_id":"same", "amount":1,"player_id":"a","currency":"ETB"}\n';
 for(const q of [signed(raw),signed('not-json'),signed('{"type":"balance","player_id":"a","currency":"ETB"}','0'.repeat(64))])assert.deepEqual(await(await app.fetch(q)).json(),{status:'ERROR'});
 assert.deepEqual(seen,[raw,'not-json','{"type":"balance","player_id":"a","currency":"ETB"}']);
});
test('different raw balance payloads cannot coalesce a refusal into somebody else\'s successful response',async()=>{
 let calls=0;const app=withBalanceSnapshots({async fetch(q){calls++;const m=await q.json();return Response.json(m.extra?{status:'ERROR'}:{status:'OK',balance:123});}},{pool,env,queue:createFairBalanceQueue({concurrency:2})});
 const results=await Promise.all(['{"type":"balance","player_id":"a","currency":"ETB"}','{"type":"balance","player_id":"a","currency":"ETB","extra":true}'].map(async raw=>(await(await app.fetch(signed(raw))).json()).status));assert.deepEqual(results,['OK','ERROR']);assert.equal(calls,2);
});
test('pool warmup opens the configured bounded connections and releases successful leases on partial failure',async()=>{
 let count=0,released=0;const p={options:{max:3},connect:async()=>{count++;if(count===2)throw Error('private connection error');return{release(){released++;}};}};
 await assert.rejects(warmBalancePool(p),/BALANCE_POOL_NOT_READY/);assert.equal(count,3);assert.equal(released,2);
});
