import test from 'node:test';import assert from 'node:assert/strict';import {createHmac} from 'node:crypto';
import {withBalanceSnapshots} from '../server/balance-snapshot.mjs';import{BalanceQueueError,createFairBalanceQueue}from'../server/fair-balance-queue.mjs';
const env={DATABASE_URL:'postgres://fixture@127.0.0.1:55432/csa_qa',CSA_KEY_ID:'fixture',CSA_SECRET:'fixture-signature-only'},pool={connect(){throw Error('No SQL in this wire fixture');}};
function request(raw,valid=true,time=String(Math.floor(Date.now()/1000))){return new Request('https://fixture.invalid/api/csa/wallet',{method:'POST',headers:{'content-type':'application/json','x-csa-key-id':env.CSA_KEY_ID,'x-csa-timestamp':time,'x-csa-signature':valid?createHmac('sha256',env.CSA_SECRET).update(time+'.'+raw).digest('hex'):'0'.repeat(64)},body:raw});}
test('distinct and sequential money callbacks preserve the exact signed body, original context and response',async()=>{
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
test('sixty-four authenticated copies of one in-flight debit share its receipt without holding up another player',async()=>{
 const queue=createFairBalanceQueue({concurrency:2,maxPendingPerPlayer:2});
 let begin,unblock;
 const running=new Promise(resolve=>{begin=resolve;}),held=new Promise(resolve=>{unblock=resolve;});
 const calls=[],joined=[];
 const app=withBalanceSnapshots({async fetch(q){
  const payload=await q.json();calls.push(payload);
  if(payload.player_id==='a'&&payload.amount===100){begin();await held;}
  return Response.json(payload.amount===101?{status:'ERROR'}:{status:'OK',balance:payload.player_id==='b'?400:900});
 }},{pool,env,movementPool:pool,movementQueue:queue,onMovementJoined:()=>joined.push(1)});
 function signed(player,amount,ray,age=0){
  const q=request(JSON.stringify({type:'debit',transaction_id:player==='a'?'same':'other',player_id:player,currency:'ETB',amount}),true,String(Math.floor(Date.now()/1000)-age));
  q.headers.set('cf-ray',ray);
  return q;
 }
 const first=app.fetch(signed('a',100,'primary')),copies=[];
 let conflict;
 try{
  await running;
  for(let i=0;i<64;i++)copies.push(app.fetch(signed('a',100,'retry-'+i,i%5)));
  conflict=app.fetch(signed('a',101,'changed-amount'));
  assert.deepEqual(await (await app.fetch(signed('b',100,'other-player'))).json(),{status:'OK',balance:400});
  assert.deepEqual(calls.map(x=>[x.player_id,x.amount]),[['a',100],['b',100]]);
 }finally{unblock();}
 const responses=await Promise.all([first,...copies].map(async r=>await(await r).json()));
 assert.deepEqual(responses,Array(65).fill({status:'OK',balance:900}));
 assert.deepEqual(await (await conflict).json(),{status:'ERROR'});
 assert.deepEqual(calls.map(x=>[x.player_id,x.amount]),[['a',100],['b',100],['a',101]]);
 assert.equal(joined.length,64);
 assert.equal(queue.stats().rejected,0);
});

test('replayed amounts with changed auth, endpoint or metadata keep their own original handling',async()=>{
 const seen=[],opts={pool,env,movementPool:pool,movementQueue:createFairBalanceQueue({concurrency:2,maxPendingPerPlayer:8})};
 const app=withBalanceSnapshots({async fetch(q){
  const data=await q.text();seen.push({auth:q.headers.get('authorization'),url:q.url,data});
  return Response.json({status:'OK',balance:1500});
 }},opts);
 const raw='{"type":"debit","transaction_id":"same","player_id":"a","currency":"ETB","amount":100}';
 const a=request(raw),b=request(raw),forged=request(raw,false);
 a.headers.set('authorization','Bearer fixture-a');b.headers.set('authorization','Bearer fixture-b');
 const differentUrl=new Request('https://fixture.invalid/api/csa/wallet?separate=1',{method:'POST',headers:request(raw).headers,body:raw});
 await Promise.all([a,b,differentUrl,forged,request(raw.replace('100','120'))].map(q=>app.fetch(q)));
 assert.equal(seen.length,5);
 assert.deepEqual(seen.map(x=>x.auth).filter(Boolean).sort(),['Bearer fixture-a','Bearer fixture-b']);
 await app.fetch(request(raw));
 assert.equal(seen.length,6,'there is no completed response cache');
});
