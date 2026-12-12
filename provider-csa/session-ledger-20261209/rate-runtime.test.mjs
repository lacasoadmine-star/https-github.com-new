import test from 'node:test';import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';import {fileURLToPath} from 'node:url';
const {Miniflare,convertV4MiniflareOptions}=await import(process.env.MINIFLARE_MODULE||'miniflare');
const root=process.env.CSA_PLAY_FIXTURE_MODULE_DIR?process.env.CSA_PLAY_FIXTURE_MODULE_DIR+'/':fileURLToPath(new URL('../releases/session-ledger-20261209/',import.meta.url));
const entry=`import {RequestSecurity as Existing} from './security/durable-entry.mjs';
import {handleRequestGate,networkIdentity} from './security/gate.mjs';
export class RequestSecurity extends Existing {constructor(ctx,env){super(ctx,env);this.guard.now=()=>1765000000000;} prime(blocked){const now=this.guard.now();this.guard.put('rates',{minute:Math.floor(now/60000),all:121,read:0,write:121,auth:0});this.guard.put('reputation',{blocked,error:blocked?'VPN_OR_PROXY_NOT_ALLOWED':undefined,categories:[],checkedAt:now,expiresAt:now+600000});return true;} }
export default {async fetch(request,env){const url=new URL(request.url);if(url.pathname==='/_fixture/prime'){const key=await networkIdentity(env.REQUEST_GUARD_SECRET,'203.0.113.7');return Response.json(await env.REQUEST_GUARD.getByName('network:'+key).prime(url.searchParams.has('blocked')));}return handleRequestGate(request,env);}};`;
test('actual SQLite Durable Object RPC admits distinct authenticated Players on a busy shared network',async()=>{
 let probes=0;
 const dependencies=['security/durable-entry.mjs','security/gate.mjs','server/route-contract.mjs'];
 if(process.env.CSA_PLAY_FIXTURE_MODULE_DIR)dependencies.push('provider-launch-check.mjs','api.mjs');
 const options={modulesRoot:root,compatibilityDate:'2026-12-01',compatibilityFlags:['global_fetch_strictly_public','fetch_redirect_error'],modules:[{type:'ESModule',path:root+'fixture-rate.mjs',contents:entry},...dependencies.map(p=>({type:'ESModule',path:root+p,contents:readFileSync(root+p,'utf8')}))],bindings:{REQUEST_GUARD_SECRET:'fixture-shared-network-proof-secret-32-bytes'},durableObjects:{REQUEST_GUARD:{className:'RequestSecurity',useSQLite:true}},outboundService:async request=>{
  assert.equal(request.url,'https://superwin-player.apdiy61.workers.dev/api/me');assert.match(request.headers.get('x-superwin-internal-read-proof'),/^[a-f0-9]{64}$/);probes++;
  const token=request.headers.get('cookie').match(/sw_session=([a-f0-9]{64})/)[1];
  return token==='f'.repeat(64)?Response.json({error:'PLAYER_LOGIN_REQUIRED'},{status:401}):Response.json({id:'private-fixture-'+token,role:'player',status:'active'});
 }};
 const mf=new Miniflare(convertV4MiniflareOptions?convertV4MiniflareOptions(options):options),origin='https://superwinn.net';
 const send=token=>mf.dispatchFetch(origin+'/api/csa/play-session',{method:'POST',headers:{origin,'cf-connecting-ip':'203.0.113.7',cookie:'sw_session='+token+'; __Host-zplay_presence=fixture-companion','x-superwin-rate-scope':'a'.repeat(64)}});
 try{
  assert.equal((await mf.dispatchFetch(origin+'/_fixture/prime')).status,200);
  for(let n=1;n<=30;n++){const token=n.toString(16).padStart(64,'0');assert.equal((await send(token)).status,204);assert.equal((await send(token)).status,204);}
  if(process.env.CSA_PLAY_FIXTURE_MODULE_DIR){
   const heavy='1'.padStart(64,'0'),other='2'.padStart(64,'0');
   // Two earlier requests were already counted for each player.
   const responses=await Promise.all(Array.from({length:119},()=>send(heavy)));
   assert.equal(responses.filter(r=>r.status===429).length,1);
   assert.equal((await send(other)).status,204);
  }
  assert.equal(probes,30);assert.equal((await send('f'.repeat(64))).status,429);
  await mf.dispatchFetch(origin+'/_fixture/prime?blocked=1');assert.equal((await send('2'.padStart(64,'0'))).status,403);
 }finally{await mf.dispose();}
});
