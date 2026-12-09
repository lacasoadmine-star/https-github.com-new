import {withSessionTransport} from '../railway-session-transport/transport.mjs';
import test from 'node:test';import assert from 'node:assert/strict';import {fileURLToPath} from 'node:url';
import {readdirSync,readFileSync} from 'node:fs';import {join} from 'node:path';
const {Miniflare,convertV4MiniflareOptions}=await import(process.env.MINIFLARE_MODULE||'miniflare');
const createRuntime=options=>new Miniflare(convertV4MiniflareOptions?convertV4MiniflareOptions(options):options);
const origin='https://superwinn.net',grant='11111111-1111-4111-8111-111111111111';
const moduleRoot=fileURLToPath(new URL('../releases/catalog-withdrawal-20261209/',import.meta.url));
const walk=directory=>readdirSync(directory,{withFileTypes:true}).flatMap(item=>item.isDirectory()?walk(join(directory,item.name)):[join(directory,item.name)]);
const main=join(moduleRoot,'player-services/entry.mjs');
const modules=[main,...walk(moduleRoot).filter(path=>path!==main&&path.endsWith('.mjs')&&!path.endsWith('.test.mjs'))].map(path=>({type:'ESModule',path,contents:readFileSync(path,'utf8')}));
test('actual Workers presentation keeps one dashboard and adds readable text with browser zoom available',async()=>{
 const f=await fixture();try{
  const response=await f.runtime.dispatchFetch(origin+'/_csa/presentation?path=/',{method:'POST',headers:{'content-type':'text/html'},body:'<!doctype html><html><head><title>Superwin</title><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no"></head><body><div id="root"></div></body></html>'});
  assert.equal(response.status,200);const html=await response.text();assert(html.includes('font-size:17px'));assert(html.includes('csa-dashboard-r3'));assert(!html.includes('user-scalable=no'));assert(!html.includes('maximum-scale=1'));assert.equal((html.match(/id="root"/g)||[]).length,1);
 }finally{await f.runtime.dispose();}
});
async function fixture({slowIdentity=false,redirectAt='',legacyMetadata=false,currencyReturn='ETB',providerGatewayFailure=false,winnersFailure=false}={}){
 const calls=[];const runtime=createRuntime({workers:[{name:'play-runtime-isolated',modules,modulesRoot:moduleRoot,compatibilityDate:process.env.SUPERWIN_WORKERS_DATE||'2026-12-01',compatibilityFlags:process.env.SUPERWIN_LEGACY_RUNTIME?[]:['global_fetch_strictly_public','fetch_redirect_error'],kvNamespaces:['SSG_OFFICIAL_REFERENCES'],bindings:{PORTAL:'player',PLAYER_ORIGIN:origin,CSA_WALLET_ORIGIN:'https://superwin-csa-wallet-runtime-staging.up.railway.app',CSA_KEY_ID:'isolated-key',CSA_SECRET:'isolated-provider-signature-secret',REQUEST_GUARD_SECRET:'isolated-internal-read-proof-secret-at-least-32-bytes'},outboundService:async request=>{
  const url=new URL(request.url);calls.push({host:url.hostname,path:url.pathname});
  if(url.hostname==='superwin-player.apdiy61.workers.dev'){
   assert.equal(url.pathname,'/api/machine-session');assert.match(request.headers.get('x-superwin-internal-read-proof')||'',/^[a-f0-9]{64}$/);
   if(redirectAt==='identity')return new Response(null,{status:302,headers:{location:'https://unapproved.fixture/private'}});
   if(slowIdentity)await new Promise(resolve=>setTimeout(resolve,7200));
   return Response.json({authenticated:true});
  }
  if(url.hostname==='superwin-csa-wallet-runtime-staging.up.railway.app'){
   if(url.pathname==='/api/csa/winners'){
    assert.equal(request.method,'GET');assert.equal(request.headers.get('cookie'),null);assert.match(request.headers.get('x-sw-winners-proof')||'',/^[a-f0-9]{64}$/);
    await new Promise(resolve=>setTimeout(resolve,30));
    return winnersFailure?new Response(null,{status:503}):Response.json({currency:'ETB',period:url.searchParams.get('period'),updated_at:'2026-12-09T05:00:00Z',winners:['fixture','disabled'].map(game_id=>({game_id,player:'10****003',amount_minor:12345,played_at:'2026-12-09T01:00:00Z'}))});
   }
   if(request.headers.has('X-Superwin-Transport-Signature')){
    const bridge=withSessionTransport({fetch:()=>{throw Error('TRANSPORT_FELL_THROUGH');}},{env:{CSA_KEY_ID:'isolated-key',CSA_SECRET:'isolated-provider-signature-secret'},log:()=>{},fetcher:async(target,init)=>{
     assert.equal(target,'https://api.casinosoftwareaggregator.com/v1/sessions');calls.push({host:'api.casinosoftwareaggregator.com',path:'/v1/sessions'});assert.equal(init.headers.cookie,undefined);const body=JSON.parse(init.body);assert.equal(body.currency,'ETB');assert.equal(body.player_id,'isolated-player');
     if(redirectAt==='provider')throw Error('redirect refused');
     if(providerGatewayFailure)return new Response('<html>502 Bad Gateway ISOLATED_PRIVATE_DATA</html>',{status:502,headers:{'content-type':'text/html'}});
     return Response.json(legacyMetadata?{launch_url:'https://api.casinosoftwareaggregator.com/play/isolated-native-token'}:{player_id:body.player_id,currency:currencyReturn,demo:false,launch_url:'https://api.casinosoftwareaggregator.com/play/isolated-native-token'});
    }});return bridge.fetch(request);
   }
   if(url.pathname==='/health')return redirectAt==='wallet'?new Response(null,{status:302,headers:{location:'https://unapproved.fixture/private'}}):Response.json({service:'superwin-csa-wallet',currency:'ETB',walletReady:true});
   assert.equal(url.pathname,'/api/csa/play-session');assert.equal(request.headers.get('cookie'),'sw_session='+'a'.repeat(64));
   const body=await request.json();calls.push({action:body.action});return Response.json(body.action==='create'?{id:grant}:{game_id:'fixture',player_id:'isolated-player',account_player_id:'isolated-original-player',email:'fixture@example.test',phone:'+251911000000',country:'ET'});
  }
  assert.equal(url.hostname,'api.casinosoftwareaggregator.com');assert.equal(request.headers.get('cookie'),null);assert.match(request.headers.get('x-signature')||'',/^[a-f0-9]{64}$/);
  if(url.pathname==='/v1/account')return Response.json({status:'active',credit:202,wallet_url:origin+'/api/csa/wallet'});
  assert.equal(url.pathname,'/v1/sessions');const body=await request.json();assert.equal(body.currency,'ETB');assert.equal(body.player_id,'isolated-player');
  if(redirectAt==='provider')return new Response(null,{status:302,headers:{location:'https://unapproved.fixture/private'}});
  if(providerGatewayFailure)return new Response('<html><h1>502 Bad Gateway</h1>ISOLATED_PRIVATE_DATA</html>',{status:502,headers:{'content-type':'text/html'}});
  await new Promise(resolve=>setTimeout(resolve,30));return Response.json(legacyMetadata?{launch_url:'https://api.casinosoftwareaggregator.com/play/isolated-native-token'}:{player_id:body.player_id,currency:currencyReturn,demo:false,launch_url:'https://api.casinosoftwareaggregator.com/play/isolated-native-token'});
 }}]});
 try{await runtime.ready;const kv=await runtime.getKVNamespace('SSG_OFFICIAL_REFERENCES');await kv.put('csa/catalog-v1',JSON.stringify({games:[{game_id:'fixture',name:'Original fixture',studio:'smartsoft',category:'slots',images:{}}],studios:[]}));}
 catch(error){await runtime.dispose();throw error;}
 const play=()=>runtime.dispatchFetch(origin+'/games/csa_fixture',{method:'POST',headers:{origin,cookie:'sw_session='+'a'.repeat(64),'content-type':'application/x-www-form-urlencoded','user-agent':'Android Mobile'},body:'mode=real'});
 return{runtime,calls,play};
}
test('restored production Workers flow opens the original verified ETB response and the original legacy response contract',async()=>{
 for(const legacyMetadata of [false,true]){
  const f=await fixture({legacyMetadata});try{
   const response=await f.play();assert.equal(response.status,200);assert.equal(response.headers.get('cache-control'),'private, no-store');assert.match(await response.text(),/<iframe[^>]*isolated-native-token/);
   assert.equal(f.calls.filter(x=>x.path==='/v1/sessions').length,1);assert.equal(f.calls.filter(x=>x.action==='create').length,1);assert.equal(f.calls.filter(x=>x.action==='open').length,1);
   assert(!f.calls.some(x=>/debit|credit|demo/.test(x.path||'')));
  }finally{await f.runtime.dispose();}
 }
});

test('actual Workers coalesces public winner reads and filters every result against the enabled catalogue',async()=>{
 const f=await fixture();try{
  const responses=await Promise.all(Array.from({length:100},()=>f.runtime.dispatchFetch(origin+'/api/csa/winners?period=day')));
  for(const response of responses){assert.equal(response.status,200);const data=await response.json();assert.equal(data.currency,'ETB');assert.equal(data.period,'day');assert.equal(data.updated_at,'2026-12-09T05:00:00Z');assert.equal(data.winners.length,1);assert.equal(data.winners[0].game.id,'csa_fixture');}
  assert.equal(f.calls.filter(c=>c.path==='/api/csa/winners').length,1);assert(!f.calls.some(c=>c.path==='/api/machine-session'||c.path==='/v1/sessions'));
  const month=await f.runtime.dispatchFetch(origin+'/api/csa/winners?period=month');assert.equal(month.status,200);assert.equal(f.calls.filter(c=>c.path==='/api/csa/winners').length,2);
 }finally{await f.runtime.dispose();}
});
test('public winner upstream failure stays a visible503 and never invents a payout',async()=>{
 const f=await fixture({winnersFailure:true});try{const response=await f.runtime.dispatchFetch(origin+'/api/csa/winners?period=day');assert.equal(response.status,503);assert.deepEqual(await response.json(),{error:'WINNERS_UNAVAILABLE'});}finally{await f.runtime.dispose();}
});
test('restored original session contract still rejects an explicit foreign currency without retrying a provider creation',async()=>{
 for(const currencyReturn of ['USD','EUR']){
  const f=await fixture({currencyReturn});try{const response=await f.play();assert.equal(response.status,502);assert.equal(f.calls.filter(x=>x.path==='/v1/sessions').length,1);assert.doesNotMatch(await response.text(),/<iframe/);}finally{await f.runtime.dispose();}
 }
});
test('restored original signed provider transport never follows a redirect',async()=>{
 const f=await fixture({redirectAt:'provider'});try{const response=await f.play();assert.equal(response.status,502);assert(!f.calls.some(x=>x.host==='unapproved.fixture'));assert.equal(f.calls.filter(x=>x.path==='/v1/sessions').length,1);}finally{await f.runtime.dispose();}
});

test('real Workers failure path makes one signed provider call and leaves the original failure response intact',async()=>{
 const f=await fixture({providerGatewayFailure:true});try{const response=await f.play();assert.equal(response.status,502);const html=await response.text();assert.match(html,/Game unavailable/);assert.doesNotMatch(html,/ISOLATED_PRIVATE_DATA/);assert.equal(f.calls.filter(x=>x.path==='/v1/sessions').length,1);assert.equal(f.calls.filter(x=>x.action==='create').length,1);assert.equal(f.calls.filter(x=>x.action==='open').length,1);assert(!f.calls.some(x=>/debit|credit|demo/.test(x.path||'')));}finally{await f.runtime.dispose();}
});
