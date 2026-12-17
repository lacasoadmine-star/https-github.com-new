import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {withBalanceSnapshots} from './balance-snapshot.mjs';
import {createCallbackQueue} from './callback-queue.mjs';
import {setTimeout as delay} from 'node:timers/promises';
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
test('unverified, altered or malformed callbacks cannot reach a money handler',async()=>{
 let calls=0;
 const app=withBalanceSnapshots({fetch:async()=>{calls++;return Response.json({status:'OK'});}},{pool:{connect(){}},env});
 const valid=signed(JSON.stringify(base));
 for(const req of [
  new Request(valid.url,{method:'POST',headers:valid.headers,body:JSON.stringify({...base,amount:1})}),
  new Request(valid.url,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(base)}),
  signed('{'),signed(JSON.stringify({...base,currency:'USD'})),signed(JSON.stringify({...base,type:'loss'}))
 ])assert.deepEqual(await (await app.fetch(req)).json(),{status:'ERROR'});
 assert.equal(calls,0);
});
