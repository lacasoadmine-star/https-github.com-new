import assert from 'node:assert/strict';
import test from 'node:test';
import {createHmac} from 'node:crypto';
import {createSessionTransport,withSessionTransport} from './session-transport.mjs';
const env={CSA_KEY_ID:'fixture-key',CSA_SECRET:'fixture-secret'},time=1796766000000;
const payload={game_id:'58059',currency:'ETB',lang:'en',device:'mobile',player_id:'private-fixture-player',email:'private-fixture@example.test',phone:'private-fixture-phone',return_url:'https://superwinn.net/api/csa/play-exit?id=01000000-0000-4000-8000-000000000001&game_id=58059'};
const mac=value=>createHmac('sha256',env.CSA_SECRET).update(value).digest('hex');
function request(data=payload,{timestamp=String(time/1000),proof=true,signature=true}={}){
 const body=JSON.stringify(data),sig=mac([timestamp,'POST','/v1/sessions',body].join('\n'));
 return new Request('https://transport.test/internal/csa/sessions',{method:'POST',headers:{'content-type':'application/json','X-Key-Id':env.CSA_KEY_ID,'X-Timestamp':timestamp,'X-Signature':signature?sig:'0'.repeat(64),'X-Superwin-Transport-Signature':proof?mac([timestamp,'POST','/internal/csa/sessions',sig+'\n'+body].join('\n')):'0'.repeat(64)},body});
}
test('a single authenticated original ETB payload and signature are forwarded once with the response unchanged',async()=>{
 const calls=[],logs=[],data={currency:'ETB',player_id:payload.player_id,launch_url:'https://api.casinosoftwareaggregator.com/play/private-fixture-token'};
 const handle=createSessionTransport({env,now:()=>time,log:r=>logs.push(r),fetcher:async(url,init)=>{calls.push({url,...init});return Response.json(data);}});
 const original=request();const headers=original.headers;const r=await handle(original);
 assert.equal(r.status,200);assert.deepEqual(await r.json(),data);assert.equal(calls.length,1);assert.equal(calls[0].url,'https://api.casinosoftwareaggregator.com/v1/sessions');assert.equal(calls[0].body,JSON.stringify(payload));assert.equal(calls[0].headers['X-Signature'],headers.get('X-Signature'));assert.equal(calls[0].headers['X-Timestamp'],headers.get('X-Timestamp'));assert.equal(calls[0].redirect,'error');assert.equal(calls[0].headers['X-Superwin-Transport-Signature'],undefined);assert.equal(calls[0].headers.cookie,undefined);assert.equal(r.headers.get('cache-control'),'private, no-store');assert.doesNotMatch(JSON.stringify(logs),/private-fixture|token|Signature|Key-Id|launch_url|email|phone|player_id/);
 assert.equal((await handle(request())).status,409);assert.equal(calls.length,1);
});
test('anonymous, forged, expired and foreign-currency/return requests cannot reach the provider',async()=>{
 let calls=0;const handle=createSessionTransport({env,now:()=>time,log:()=>{},fetcher:async()=>{calls++;throw Error();}});
 for(const r of [new Request('https://transport.test/internal/csa/sessions',{method:'POST'}),request(payload,{proof:false}),request(payload,{signature:false}),request(payload,{timestamp:String(time/1000-31)}),request({...payload,currency:'USD'}),request({...payload,return_url:payload.return_url.replace('superwinn.net','foreign.test')}),request({...payload,return_url:payload.return_url.replace('game_id=58059','game_id=47584')})])assert.ok((await handle(r)).status>=400);
 assert.equal(calls,0);assert.equal((await handle(new Request('https://transport.test/elsewhere'))).status,404);
});
test('an ambiguous connection failure never retries, and a duplicate cannot open another session',async()=>{
 let calls=0;const handle=createSessionTransport({env,now:()=>time,log:()=>{},fetcher:async()=>{calls++;throw Error('private-fixture-network');}});
 assert.equal((await handle(request())).status,502);assert.equal((await handle(request())).status,409);assert.equal(calls,1);
});
test('provider refusal bytes and status remain intact without response headers or sensitive logging',async()=>{
 const logs=[],handle=createSessionTransport({env,now:()=>time,log:r=>logs.push(r),fetcher:async()=>new Response('private-fixture-upstream',{status:502,headers:{'content-type':'text/plain','set-cookie':'private-fixture-cookie'}})});
 const r=await handle(request());assert.equal(r.status,502);assert.equal(await r.text(),'private-fixture-upstream');assert.equal(r.headers.get('set-cookie'),null);assert.doesNotMatch(JSON.stringify(logs),/private-fixture/);
});
test('the existing wallet route relays only signed launch traffic; original auth, grants and callbacks are untouched',async()=>{
 const previousCalls=[],upstream=[],response=Response.json({original:true});
 const original={async fetch(...args){previousCalls.push(args);return response;}};
 const app=withSessionTransport(original,{env,now:()=>time,log:()=>{},fetcher:async(url,init)=>{upstream.push({url,...init});return Response.json({launch_url:'https://api.casinosoftwareaggregator.com/play/private-fixture-token'});}});
 for(const path of ['/api/csa/play-session','/api/csa/wallet','/api/me','/api/login','/api/register','/health']){
  const req=new Request('https://wallet.test'+path,{method:'POST',headers:{cookie:'private-fixture-cookie'},body:'original-body'});assert.equal(await app.fetch(req,'original-context'),response);assert.equal(previousCalls.at(-1)[0],req);assert.equal(previousCalls.at(-1)[1],'original-context');assert.equal(await req.text(),'original-body');
 }
 assert.equal(upstream.length,0);const signed=request();const req=new Request('https://wallet.test/api/csa/play-session',signed);assert.equal((await app.fetch(req)).status,200);assert.equal(upstream.length,1);assert.equal(previousCalls.length,6);
});
test('a callback during launch reports only booleans and status, preserving the original wallet response and body',async()=>{
 let release,entered;const ready=new Promise(r=>entered=r),wait=new Promise(r=>release=r),logs=[],seen=[];
 const original={async fetch(req){seen.push(await req.text());return Response.json({status:'ERROR',private:'private-fixture-value'});}};
 const app=withSessionTransport(original,{env,now:()=>time,log:r=>logs.push(r),fetcher:async()=>{entered();await wait;return Response.json({launch_url:'https://api.casinosoftwareaggregator.com/play/private-fixture-token'});}});
 const opening=app.fetch(new Request('https://wallet.test/api/csa/play-session',request()));await ready;
 const body=JSON.stringify({type:'balance',currency:'ETB',player_id:payload.player_id});
 const response=await app.fetch(new Request('https://wallet.test/api/csa/wallet',{method:'POST',body}));assert.deepEqual(await response.json(),{status:'ERROR',private:'private-fixture-value'});assert.deepEqual(seen,[body]);
 const record=logs.find(r=>r.event==='superwin_wallet_launch_check');assert.deepEqual(record,{event:'superwin_wallet_launch_check',matchesInFlight:true,operation:'balance',currencyEtb:true,result:'ERROR'});assert.doesNotMatch(JSON.stringify(logs),/private-fixture/);
 release();assert.equal((await opening).status,200);
});
