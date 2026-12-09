import test from 'node:test';import assert from 'node:assert/strict';import {createHmac} from 'node:crypto';
import {withBalanceSnapshots} from '../server/balance-snapshot.mjs';import{BalanceQueueError}from'../server/fair-balance-queue.mjs';
const env={DATABASE_URL:'postgres://fixture@127.0.0.1:55432/csa_qa',CSA_KEY_ID:'fixture',CSA_SECRET:'fixture-signature-only'},pool={connect(){throw Error('No SQL in this wire fixture');}};
function request(raw,valid=true){const time=String(Math.floor(Date.now()/1000));return new Request('https://fixture.invalid/api/csa/wallet',{method:'POST',headers:{'content-type':'application/json','x-csa-key-id':env.CSA_KEY_ID,'x-csa-timestamp':time,'x-csa-signature':valid?createHmac('sha256',env.CSA_SECRET).update(time+'.'+raw).digest('hex'):'0'.repeat(64)},body:raw});}
test('money admission preserves each exact signed body, original context and original response without coalescing',async()=>{
 const seen=[],lanes=[],context={original:true},reply=new Response('original',{status:202,headers:{'x-original':'kept'}});
 const app=withBalanceSnapshots({async fetch(q,c){assert.equal(c,context);seen.push(await q.text());return reply;}},{pool,env,movementPool:pool,movementQueue:{run(key,work){lanes.push(key);return work();}},queue:{run(){assert.fail('Money entered balance queue');}}});
 const raws=[' {"type":"debit", "transaction_id":"id", "player_id":"a", "currency":"ETB", "amount":100}\n','{"type":"credit","transaction_id":"win","player_id":"a","currency":"ETB","amount":777}','{"type":"credit","transaction_id":"refund","player_id":"b","currency":"ETB","amount":100,"rollback":true}'];
 for(const raw of [...raws,raws[0]])assert.equal(await app.fetch(request(raw),context),reply);
 assert.deepEqual(seen,[...raws,raws[0]]);assert.deepEqual(lanes,['a','a','b','a']);
});
test('forged, malformed and invalid-currency requests retain original rejection without movement admission',async()=>{
 const seen=[],app=withBalanceSnapshots({async fetch(q){seen.push(await q.text());return Response.json({status:'ERROR'});}},{pool,env,movementPool:pool,movementQueue:{run(){assert.fail('Unverified request admitted');}}});
 const raw='{"type":"debit","transaction_id":"id","player_id":"a","currency":"ETB","amount":100}';
 for(const q of[request(raw,false),request('bad-json'),request(raw.replace('ETB','USD'))])assert.deepEqual(await(await app.fetch(q)).json(),{status:'ERROR'});
 assert.equal(seen.length,3);
});
test('rejected admission starts no financial work and retains the existing provider ERROR wire contract',async()=>{
 for(const code of['BALANCE_QUEUE_FULL','BALANCE_QUEUE_TIMEOUT']){
  const app=withBalanceSnapshots({fetch(){assert.fail('Rejected money executed');}},{pool,env,movementPool:pool,movementQueue:{run(){return Promise.reject(new BalanceQueueError(code));}}});
  const response=await app.fetch(request('{"type":"debit","transaction_id":"id","player_id":"a","currency":"ETB","amount":100}'));assert.equal(response.status,200);assert.deepEqual(await response.json(),{status:'ERROR'});
 }
 assert.throws(()=>withBalanceSnapshots({fetch(){}},{pool,env,movementPool:pool}),/MOVEMENT_ISOLATION_CONFIGURATION/);
});
