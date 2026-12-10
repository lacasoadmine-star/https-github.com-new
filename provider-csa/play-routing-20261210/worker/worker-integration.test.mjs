import assert from 'node:assert/strict';
import test from 'node:test';
import {installCsa} from './worker.mjs';
import {scopeCorrelation} from './wallet-trace.mjs';

test('actual gateway forwards signed callback bytes once and preserves the original public response contract',async()=>{
 const priorWarn=console.warn;
 try{
  for(const type of ['balance','bet']){
   const records=[],tasks=[],calls=[];
   console.warn=record=>records.push(record);
   const raw=' { "type": "'+type+'", "player_id": "fixture-scoped-player", "currency": "ETB", "extra": "DO_NOT_LOG_PRIVATE" } ';
   const env={PORTAL:'player',REQUEST_GUARD_SECRET:'fictional-fixture-only-secret',CSA_WALLET:{handle:async(request)=>{
    calls.push({text:await request.text(),signature:request.headers.get('x-csa-signature')});
    return Response.json({status:'ERROR',error:'PLAY_SESSION_EXPIRED'});
   }}};
   const app=installCsa({fetch:async()=>{throw Error('unexpected original route');}});
   const response=await app.fetch(new Request('https://example.test/api/csa/wallet',{method:'POST',headers:{'content-type':'application/json','x-csa-signature':'fictional-fixture-signature'},body:raw}),env,{waitUntil:p=>tasks.push(p)});
   assert.equal(response.status,200);assert.deepEqual(await response.json(),{status:'ERROR'});
   assert.deepEqual(calls,[{text:raw,signature:'fictional-fixture-signature'}]);
   await Promise.all(tasks);
   const trace=records.find(r=>r?.event==='csa_wallet_balance_result');
   if(type==='balance'){
    assert(trace);assert.equal(trace.scopeCorrelation,await scopeCorrelation('fixture-scoped-player',env));
    assert.equal(trace.status,'ERROR');
   }else assert.equal(trace,undefined);
   const logged=JSON.stringify(records);
   for(const privateValue of ['fixture-scoped-player','fictional-fixture-only-secret','fictional-fixture-signature','DO_NOT_LOG_PRIVATE'])assert(!logged.includes(privateValue));
  }
 }finally{console.warn=priorWarn;}
});
