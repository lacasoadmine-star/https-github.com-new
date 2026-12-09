import test from 'node:test';
import assert from 'node:assert/strict';
import {providerRequest,launchUrl,signRequest} from './api.mjs';
const env={CSA_KEY_ID:'fixture-key',CSA_SECRET:'fixture-secret-only'},now=1796780000000;
const payload={game_id:'58069',currency:'ETB',player_id:'private-player-fixture',phone:'private-phone-fixture',return_url:'https://superwinn.net/api/csa/play-exit?id=fixture'};
async function capture(run){const old=console.warn,records=[];console.warn=v=>records.push(v);try{return {result:await run(),records};}finally{console.warn=old;}}
test('a successful response keeps the documented real ETB contract and exact signed request',async()=>{
 let count=0;const value={launch_url:'https://api.casinosoftwareaggregator.com/play/fixture',player_id:payload.player_id,currency:'ETB',demo:false};
 const data=await providerRequest(env,'POST','/v1/sessions',payload,{now,fetcher:async(url,init)=>{
  count++;assert.equal(url,'https://api.casinosoftwareaggregator.com/v1/sessions');assert.equal(init.redirect,'error');assert.equal(init.body,JSON.stringify(payload));assert.equal(init.headers['X-Signature'],await signRequest(env.CSA_SECRET,String(now/1000),'POST','/v1/sessions',JSON.stringify(payload)));assert.equal(init.headers.cookie,undefined);return Response.json(value);
 }});assert.deepEqual(data,value);assert.equal(count,1);assert.equal(launchUrl(data),value.launch_url);
});
test('HTTP 502 and LAUNCH_FAILED each make one upstream attempt and log a private safe cause',async()=>{
 for(const response of [new Response('error code: 502',{status:502,headers:{'content-type':'text/plain'}}),Response.json({error:'LAUNCH_FAILED',private:'private-player-fixture'},{status:502})]){
  let count=0;const {records}=await capture(async()=>{await assert.rejects(providerRequest(env,'POST','/v1/sessions',payload,{now,fetcher:async()=>{count++;return response;}}),e=>e.status===502&&['PROVIDER_GATEWAY_UNAVAILABLE','LAUNCH_FAILED'].includes(e.code));});
  assert.equal(count,1);assert.equal(records.length,1);assert.equal(records[0].upstreamStatus,502);assert.equal(records[0].attempts,1);assert.doesNotMatch(JSON.stringify(records),/private-player|private-phone|fixture-secret|launch_url|signature/i);
 }
});
test('non-JSON response diagnostics contain categories and byte counts without upstream body or headers',async()=>{
 const {records}=await capture(async()=>assert.rejects(providerRequest(env,'POST','/v1/sessions',payload,{now,fetcher:async()=>new Response('<html>Bad Gateway PRIVATE-SECRET-FIXTURE</html>',{status:502,headers:{'content-type':'text/html','set-cookie':'PRIVATE-SECRET-FIXTURE'}})}),/PROVIDER_GATEWAY_UNAVAILABLE/));
 assert.equal(records[0].bodyClassification,'gateway');assert.equal(records[0].mimeCategory,'html');assert(records[0].bodyBytes>0);assert.doesNotMatch(JSON.stringify(records),/PRIVATE-SECRET-FIXTURE|<html>|set-cookie/);
});
test('null, array, empty and oversized provider responses fail with a recorded bounded response error',async()=>{
 for(const body of ['null','[]','', 'x'.repeat(1024*1024+1)]){
  const {records}=await capture(async()=>assert.rejects(providerRequest(env,'POST','/v1/sessions',payload,{now,fetcher:async()=>new Response(body,{headers:{'content-type':'application/json'}})}),/PROVIDER_INVALID_RESPONSE/));
  assert.equal(records.length,1);assert(['invalid_json','invalid_shape','body_limit'].includes(records[0].kind));
 }
});
test('ambiguous timeouts and network failures never create a second provider session',async()=>{
 for(const name of ['TimeoutError','AbortError','TypeError']){let count=0;const {records}=await capture(async()=>assert.rejects(providerRequest(env,'POST','/v1/sessions',payload,{now,fetcher:async()=>{count++;throw Object.assign(Error('PRIVATE-SECRET-FIXTURE'),{name});}}),/PROVIDER_CONNECTION_UNAVAILABLE/));assert.equal(count,1);assert.equal(records[0].kind,name==='TypeError'?'network_failure':'timeout');assert.doesNotMatch(JSON.stringify(records),/PRIVATE-SECRET-FIXTURE/);}
});
test('genuine entitlement, currency and throttling refusals retain their provider status and code',async()=>{
 for(const [status,error] of [[404,'GAME_NOT_FOUND'],[403,'GAME_NOT_AVAILABLE_IN_COUNTRY'],[400,'CURRENCY_NOT_SUPPORTED_BY_GAME'],[429,'RATE_LIMITED']]){
  const {records}=await capture(async()=>assert.rejects(providerRequest(env,'POST','/v1/sessions',payload,{now,fetcher:async()=>Response.json({error},{status})}),e=>e.status===status&&e.code===error));assert.equal(records[0].providerCode,error);assert.equal(records[0].upstreamStatus,status);
 }
});
test('launch URLs remain limited to the original provider and exact authorized SmartSoft loader',()=>{
 assert.equal(launchUrl({launch_url:'https://eu-server.ssgportal.com/GameLauncher/Loader.aspx?fixture=1'}),'https://eu-server.ssgportal.com/GameLauncher/Loader.aspx?fixture=1');
 for(const url of ['http://api.casinosoftwareaggregator.com/play/x','https://attacker.invalid/play/x','https://eu-server.ssgportal.com/other','https://user:pass@api.casinosoftwareaggregator.com/play/x'])assert.throws(()=>launchUrl({launch_url:url}),/PROVIDER_LAUNCH_INVALID/);
});
