import test from 'node:test';import assert from 'node:assert/strict';import {fileURLToPath} from 'node:url';
import {readdirSync,readFileSync} from 'node:fs';import {join} from 'node:path';
const {Miniflare,convertV4MiniflareOptions}=await import(process.env.MINIFLARE_MODULE||'miniflare');
const createRuntime=options=>new Miniflare(convertV4MiniflareOptions?convertV4MiniflareOptions(options):options);
const origin='https://superwinn.net',grant='11111111-1111-4111-8111-111111111111';
const moduleRoot=fileURLToPath(new URL('../releases/etb-20261208/',import.meta.url));
const walk=directory=>readdirSync(directory,{withFileTypes:true}).flatMap(item=>item.isDirectory()?walk(join(directory,item.name)):[join(directory,item.name)]);
const main=join(moduleRoot,'player-services/entry.mjs');
const modules=[main,...walk(moduleRoot).filter(path=>path!==main&&path.endsWith('.mjs')&&!path.endsWith('.test.mjs'))].map(path=>({type:'ESModule',path,contents:readFileSync(path,'utf8')}));
async function fixture({slowIdentity=false,redirectAt=''}={}){
 const calls=[];const runtime=createRuntime({workers:[{name:'play-runtime-isolated',modules,modulesRoot:moduleRoot,compatibilityDate:process.env.SUPERWIN_WORKERS_DATE||'2026-12-01',compatibilityFlags:process.env.SUPERWIN_LEGACY_RUNTIME?[]:['global_fetch_strictly_public','fetch_redirect_error'],kvNamespaces:['SSG_OFFICIAL_REFERENCES'],bindings:{PORTAL:'player',PLAYER_ORIGIN:origin,CSA_WALLET_ORIGIN:'https://wallet.fixture',CSA_KEY_ID:'isolated-key',CSA_SECRET:'isolated-provider-signature-secret',REQUEST_GUARD_SECRET:'isolated-internal-read-proof-secret-at-least-32-bytes'},outboundService:async request=>{
  const url=new URL(request.url);calls.push({host:url.hostname,path:url.pathname});
  if(url.hostname==='superwin-player.apdiy61.workers.dev'){
   assert.equal(url.pathname,'/api/machine-session');assert.match(request.headers.get('x-superwin-internal-read-proof')||'',/^[a-f0-9]{64}$/);
   if(redirectAt==='identity')return new Response(null,{status:302,headers:{location:'https://unapproved.fixture/private'}});
   if(slowIdentity)await new Promise(resolve=>setTimeout(resolve,7200));
   return Response.json({authenticated:true});
  }
  if(url.hostname==='wallet.fixture'){
   if(url.pathname==='/health')return redirectAt==='wallet'?new Response(null,{status:302,headers:{location:'https://unapproved.fixture/private'}}):Response.json({service:'superwin-csa-wallet',currency:'ETB',walletReady:true});
   assert.equal(url.pathname,'/api/csa/play-session');assert.equal(request.headers.get('cookie'),'sw_session='+'a'.repeat(64));
   const body=await request.json();calls.push({action:body.action});return Response.json(body.action==='create'?{id:grant}:{game_id:'fixture',player_id:'isolated-player',account_player_id:'isolated-original-player',email:'fixture@example.test',phone:'+251911000000',country:'ET'});
  }
  assert.equal(url.hostname,'api.casinosoftwareaggregator.com');assert.equal(request.headers.get('cookie'),null);assert.match(request.headers.get('x-signature')||'',/^[a-f0-9]{64}$/);
  if(url.pathname==='/v1/account')return Response.json({status:'active',credit:202,wallet_url:origin+'/api/csa/wallet'});
  assert.equal(url.pathname,'/v1/sessions');const body=await request.json();assert.equal(body.currency,'ETB');assert.equal(body.player_id,'isolated-player');
  if(redirectAt==='provider')return new Response(null,{status:302,headers:{location:'https://unapproved.fixture/private'}});
  await new Promise(resolve=>setTimeout(resolve,30));return Response.json({player_id:body.player_id,currency:'ETB',demo:false,launch_url:'https://api.casinosoftwareaggregator.com/play/isolated-native-token'});
 }}]});
 try{await runtime.ready;const kv=await runtime.getKVNamespace('SSG_OFFICIAL_REFERENCES');await kv.put('csa/catalog-v1',JSON.stringify({games:[{game_id:'fixture',name:'Original fixture',studio:'smartsoft',category:'slots',images:{}}],studios:[]}));}
 catch(error){await runtime.dispose();throw error;}
 const play=()=>runtime.dispatchFetch(origin+'/games/csa_fixture',{method:'POST',headers:{origin,cookie:'sw_session='+'a'.repeat(64),'content-type':'application/x-www-form-urlencoded','user-agent':'Android Mobile'},body:'mode=real'});
 return{runtime,calls,play};
}
test('actual Workers runtime opens one verified ETB iframe for 100 concurrent duplicate Play requests',async()=>{
 const f=await fixture();try{
  const responses=await Promise.all(Array.from({length:100},()=>f.play()));assert(responses.every(r=>r.status===200),JSON.stringify({statuses:responses.map(r=>[r.status,r.headers.get('x-superwin-play-result')]).slice(0,3),calls:f.calls}));
  for(const r of responses){assert.equal(r.headers.get('cache-control'),'private, no-store');assert.equal(r.headers.get('x-superwin-play-result'),'ETB_SESSION_CREATED');assert.match(await r.text(),/<iframe[^>]*isolated-native-token/);}
  assert.equal(f.calls.filter(x=>x.path==='/v1/sessions').length,1);assert.equal(f.calls.filter(x=>x.action==='create').length,1);assert.equal(f.calls.filter(x=>x.action==='open').length,1);assert(!f.calls.some(x=>/debit|credit|demo/.test(x.path||'')));
 }finally{await f.runtime.dispose();}
});

test('actual Workers runtime never follows identity, wallet or signed provider redirects',async()=>{
 for(const redirectAt of ['identity','wallet','provider']){
  const f=await fixture({redirectAt});try{
   const response=await f.play();assert.equal(response.status,redirectAt==='provider'?502:503);assert.equal(response.headers.has('location'),false);assert(!f.calls.some(x=>x.host==='unapproved.fixture'));
   if(redirectAt!=='provider')assert(!f.calls.some(x=>x.action||x.path==='/v1/sessions'));
  }finally{await f.runtime.dispose();}
 }
});
test('actual Workers runtime bounds a stalled original identity read and never creates a grant or provider session',async()=>{
 const f=await fixture({slowIdentity:true});try{
  const started=performance.now(),response=await f.play(),elapsed=performance.now()-started;
  assert.equal(response.status,503);assert.equal(response.headers.get('x-superwin-play-result'),'PLAYER_SESSION_UNAVAILABLE');assert(elapsed>=5000&&elapsed<7100,'Identity deadline elapsed '+elapsed+' '+JSON.stringify(f.calls));
  assert(!f.calls.some(x=>x.action||x.path==='/v1/sessions'));assert.equal(response.headers.has('set-cookie'),false);
 }finally{await f.runtime.dispose();}
});
