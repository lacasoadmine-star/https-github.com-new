import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {withActivePlayRenewal,createPlaySessionAdmission} from './play-session-scope.mjs';
import {createFairBalanceQueue} from './fair-balance-queue.mjs';
import {withBalanceSnapshots} from './balance-snapshot.mjs';
import {createCallbackQueue} from './callback-queue.mjs';
import {setTimeout as delay} from 'node:timers/promises';

const grant='00000000-0000-4000-a000-000000000001';
const make=(action='heartbeat',id=grant,user='a',origin='https://player.test')=>new Request('https://wallet.test/api/csa/play-session',{
 method:'POST',headers:{cookie:'sw_session='+user.repeat(64),origin,'content-type':'application/json'},body:JSON.stringify({action,id})});
const admission=()=>{
 const lane=()=>({pool:{},queue:createFairBalanceQueue({concurrency:3,maxPendingPerPlayer:4})});
 return createPlaySessionAdmission({active:lane(),launch:lane(),connectionString:'fixture'});
};
test('repeated identical heartbeats do not exhaust Play admission or cross player or grant boundaries',async()=>{
 let calls=0;
 const run=withActivePlayRenewal(async req=>{
  calls++;await delay(20);
  const {id}=await req.json();
  if(req.headers.get('origin')!=='https://player.test')return new Response(null,{status:403});
  return Response.json({active:true,expires:Date.now()+900000,id,owner:req.headers.get('cookie').slice(-1)});
 },{admit:admission()});
 const next=grant.slice(0,-1)+'2';
 const replies=await Promise.all([...Array.from({length:30},()=>run(make())),run(make('heartbeat',next)),run(make('heartbeat',grant,'b')),run(make('heartbeat',grant,'a','https://other.test'))]);
 assert.equal(replies.pop().status,403);
 assert.equal((await replies.pop().json()).owner,'b');
 assert.equal((await replies.pop().json()).id,next);
 for(const r of replies){assert.equal(r.status,200);assert.equal((await r.json()).id,grant);}
 assert.equal(calls,4);
 await run(make());assert.equal(calls,5);
});
test('end separates heartbeat generations and create/open are never reused',async()=>{
 let closed=false,opens=0;
 const run=withActivePlayRenewal(async req=>{
  const {action}=await req.json();await delay(4);
  if(action==='end')closed=true;
  if(action==='create'||action==='open')opens++;
  return Response.json({active:!closed},{status:closed&&action==='heartbeat'?410:200});
 },{admit:admission()});
 const r=await Promise.all([run(make()),run(make('end')),run(make())]);
 assert.deepEqual(r.map(x=>x.status),[200,200,410]);
 await Promise.all(['create','create','open','open'].map(action=>run(make(action))));
 assert.equal(opens,4);
});
const env={DATABASE_URL:'fixture',CSA_KEY_ID:'fixture',CSA_SECRET:'fixture-only'};
function signed(raw){
 const ts=String(Math.floor(Date.now()/1000));
 return new Request('https://wallet.test/api/csa/wallet',{method:'POST',headers:{
  'content-type':'application/json','content-length':String(Buffer.byteLength(raw)),
  'x-csa-key-id':env.CSA_KEY_ID,'x-csa-timestamp':ts,
  'x-csa-signature':createHmac('sha256',env.CSA_SECRET).update(ts+'.'+raw).digest('hex')},body:raw});
}
const base={type:'credit',currency:'ETB',player_id:'test1',transaction_id:'tx1',round_id:'r1',amount:5000};
test('ambiguous signed amounts and duplicate fields never enter the original money handler',async()=>{
 let calls=0;
 const app=withBalanceSnapshots({fetch:async()=>{calls++;return Response.json({status:'OK'});}},{pool:{connect(){}},movementPool:{connect(){}},env,movementQueue:createCallbackQueue()});
 for(const tail of ['"amount":710000','"player_id":"test2"','"\\u0061mount":12','"transaction_id":"other"']){
  const r=await app.fetch(signed(JSON.stringify(base).slice(0,-1)+','+tail+'}'));
  assert.equal((await r.json()).status,'ERROR');
 }
 for(const value of ['9007199254740990.5','1.00000000000000001','1e-400']){
  const r=await app.fetch(signed(JSON.stringify(base).replace('5000',value)));
  assert.equal((await r.json()).status,'ERROR');
 }
 assert.equal(calls,0);
 for(const value of ['5000','5000.00','5e3']){
  const r=await app.fetch(signed(JSON.stringify({...base,extra:{amount:20},reason:'foo "amount":11'}).replace('5000',value)));
  assert.equal((await r.json()).status,'OK');
 }
 assert.equal(calls,3);
});
test('delivery spacing and timestamp changes share one pending signed movement only',async()=>{
 let calls=0;
 const app=withBalanceSnapshots({fetch:async()=>{calls++;await delay(20);return Response.json({status:'OK'});}},{pool:{connect(){}},movementPool:{connect(){}},env,movementQueue:createCallbackQueue()});
 const results=await Promise.all(Array.from({length:24},(_,i)=>app.fetch(signed(JSON.stringify({...base,timestamp:i},null,i%5)))));
 for(const response of results)assert.equal((await response.json()).status,'OK');
 assert.equal(calls,1);
 await app.fetch(signed(JSON.stringify(base)));assert.equal(calls,2);
});
