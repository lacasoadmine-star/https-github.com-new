import test from'node:test';import assert from'node:assert/strict';import{createHmac}from'node:crypto';
import{exportOfficialRounds}from'./provider-round-export.mjs';
const env={CSA_KEY_ID:'fixture-key',CSA_SECRET:'fixture-secret'},now=()=>Date.parse('2026-12-05T01:00:00Z');
const input={playerId:'owned_fixture',from:'2026-12-04 00:00:00',to:'2026-12-05 00:00:00'};
test('official export uses signed GET only and encodes the documented UTC window',async()=>{
 const r=await exportOfficialRounds(input,{env,now,fetcher:async(url,init)=>{
  const u=new URL(url);assert.equal(init.method,'GET');assert.equal(init.body,undefined);assert.equal(u.searchParams.get('currency'),'ETB');assert.equal(u.searchParams.get('from'),input.from);
  const ts=String(Math.floor(now()/1000)),expected=createHmac('sha256',env.CSA_SECRET).update([ts,'GET',u.pathname+u.search,''].join('\n')).digest('hex');assert.equal(init.headers['X-Signature'],expected);
  return Response.json({player_id:input.playerId,total:0,rounds:[]});
 }});assert.equal(r.paginationComplete,true);assert.equal(r.productionMutations,0);assert(!JSON.stringify(r).includes(env.CSA_SECRET));
});
test('bounded pagination is reported as partial instead of pretending to contain every round',async()=>{
 const r=await exportOfficialRounds({...input,maxPages:1},{env,now,fetcher:async()=>Response.json({player_id:input.playerId,total:501,rounds:Array.from({length:500},(_,i)=>({round_id:'r'+i}))})});assert.equal(r.paginationComplete,false);assert.equal(r.nextOffset,500);
});
test('changing totals, another Player identity and truncated empty pages are rejected',async()=>{
 for(const response of[{player_id:'another',total:0,rounds:[]},{player_id:input.playerId,total:1,rounds:[]}])await assert.rejects(exportOfficialRounds(input,{env,now,fetcher:async()=>Response.json(response)}));
 let n=0;await assert.rejects(exportOfficialRounds(input,{env,now,fetcher:async()=>Response.json({player_id:input.playerId,total:++n===1?501:502,rounds:[{}]})}),/ROUND_HISTORY_CHANGED/);
});
test('invalid calendar dates, future/reversed/oversized windows and workload limits never contact provider',async()=>{
 for(const extra of[{from:'2026-02-31 00:00:00'},{from:'2026-12-05 00:00:01'},{to:'2026-12-06 00:00:00'},{from:'2026-01-01 00:00:00'},{maxPages:100},{playerId:'../x'}])await assert.rejects(exportOfficialRounds({...input,...extra},{env,now,fetcher:()=>{throw Error('Must not contact provider');}}));
});
