// Explicit isolated transport: no production account, wallet, wager or network.
import assert from 'node:assert/strict';
import {readdirSync,readFileSync,existsSync} from 'node:fs';
import {join} from 'node:path';
const {Miniflare,convertV4MiniflareOptions}=await import(process.env.MINIFLARE_MODULE||'miniflare');
const root=process.env.CSA_CONTINUITY_MODULE_DIR||process.env.CSA_PLAY_FIXTURE_MODULE_DIR;
if(!root)throw Error('EXPLICIT_PROVIDER_MODULE_FIXTURE_REQUIRED');
const walk=path=>readdirSync(path,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(join(path,e.name)):[join(path,e.name)]);
const main=join(root,existsSync(join(root,'guest-play-entry-20261212/entry.mjs'))?'guest-play-entry-20261212/entry.mjs':'stability-entry.mjs');
const modules=[main,...walk(root).filter(p=>p!==main&&p.endsWith('.mjs'))].map(path=>({type:'ESModule',path,contents:readFileSync(path,'utf8')}));
export const defaultOrigin='https://superwinn.net',auth='sw_session='+'a'.repeat(64),stableId='zplay_'+'1'.repeat(48);
export function cookieJar(){const jar=new Map([['sw_session','a'.repeat(64)]]);return{jar,header:()=>[...jar].map(([k,v])=>k+'='+v).join('; '),apply(response){for(const line of response.headers.getSetCookie()){const first=line.split(';')[0],at=first.indexOf('='),name=first.slice(0,at);if(/Max-Age=0(?:;|$)/.test(line))jar.delete(name);else jar.set(name,first.slice(at+1));}}};}
export async function multiGameFixture({origin=defaultOrigin}={}){
 const calls=[],grants=new Map();let seq=0,now=Date.now(),nativeActive=true,heartbeatFailure=false;
 const options={workers:[{name:'multigame-continuity-fixture',modules,modulesRoot:root,compatibilityDate:'2026-12-01',compatibilityFlags:['global_fetch_strictly_public','fetch_redirect_error'],kvNamespaces:['SSG_OFFICIAL_REFERENCES'],bindings:{PORTAL:'player',PLAYER_ORIGIN:origin,CSA_WALLET_ORIGIN:'https://superwin-csa-wallet-runtime-staging.up.railway.app',CSA_KEY_ID:'isolated-key',CSA_SECRET:'isolated-provider-signature-secret',REQUEST_GUARD_SECRET:'isolated-internal-read-proof-secret-at-least-32-bytes'},outboundService:async request=>{
  const url=new URL(request.url);calls.push({method:request.method,host:url.hostname,path:url.pathname});
  if(url.hostname==='superwin-player.apdiy61.workers.dev')return nativeActive?Response.json({authenticated:true}):Response.json({authenticated:false},{status:401});
  if(url.hostname==='superwin-csa-wallet-runtime-staging.up.railway.app'){
   assert.equal(url.pathname,'/api/csa/play-session');const body=await request.json(),token=request.headers.get('cookie')?.match(/(?:^|;\s*)sw_session=([a-f0-9]{64})/)?.[1];calls.push({action:body.action,id:body.id,game:body.game_id});
   if(!nativeActive||token!=='a'.repeat(64))return Response.json({error:'ACTIVE_PLAYER_SESSION_REQUIRED'},{status:401});
   if(body.action==='create'){
    const id=String(++seq).padStart(8,'0')+'-1111-4111-8111-111111111111';
    for(const grant of grants.values())if(grant.game===body.game_id&&grant.state==='pending')grant.state='ended';
    grants.set(id,{id,game:body.game_id,token,state:'pending',expires:now+3600000});return Response.json({id});
   }
   const grant=grants.get(body.id);if(!grant||grant.token!==token||grant.expires<=now)return Response.json({error:'PLAY_SESSION_EXPIRED'},{status:410});
   if(body.action==='open'&&grant.state==='pending'){
    for(const g of grants.values())if(g!==grant&&g.game===grant.game&&g.state==='active')g.state='ended';
    grant.state='active';return Response.json({game_id:grant.game,player_id:'nw_s_'+grant.id.replaceAll('-',''),account_player_id:stableId,email:'fixture@example.test',phone:'+251911000000',country:'ET'});
   }
   if(body.action==='heartbeat'&&grant.state==='active')return heartbeatFailure?Response.json({error:'PLAY_SESSION_UNAVAILABLE'},{status:503}):Response.json({active:true,expires:grant.expires});
   if(body.action==='end'){grant.state='ended';return Response.json({ended:true});}
   return Response.json({error:'PLAY_SESSION_EXPIRED'},{status:410});
  }
  assert.equal(url.hostname,'api.casinosoftwareaggregator.com');
  if(url.pathname==='/v1/account')return Response.json({status:'active',credit:202,wallet_url:origin+'/api/csa/wallet'});
  assert.equal(url.pathname,'/v1/sessions');assert.equal(request.headers.get('cookie'),null);const payload=await request.json();assert.equal(payload.currency,'ETB');assert.equal(payload.player_id,stableId);calls.push({providerSession:true,playerId:payload.player_id,game:payload.game_id});
  return Response.json({currency:'ETB',player_id:payload.player_id,demo:false,launch_url:'https://api.casinosoftwareaggregator.com'+(new URL(origin).port?':'+new URL(origin).port:'')+'/play/isolated_'+payload.game_id+'_'+seq});
 }}]};
 const runtime=new Miniflare(convertV4MiniflareOptions?convertV4MiniflareOptions(options):options);
 try{await runtime.ready;const kv=await runtime.getKVNamespace('SSG_OFFICIAL_REFERENCES');await kv.put('csa/catalog-v1',JSON.stringify({games:['gamea','gameb','gamec'].map((game_id,i)=>({game_id,name:'Fixture '+game_id,demo:false,studio:['smartsoft','pragmaticplay','kagaming'][i],category:'slots',images:{}})),studios:[]}));}catch(error){await runtime.dispose();throw error;}
 const path=game=>'/games/csa_'+game;
 return{runtime,calls,grants,origin,path,advance:ms=>{now+=ms;},revoke:()=>{nativeActive=false;},setHeartbeatFailure:value=>{heartbeatFailure=value;},
  play:(game,cookie=auth)=>runtime.dispatchFetch(origin+path(game),{method:'POST',redirect:'manual',headers:{origin,cookie,'content-type':'application/x-www-form-urlencoded',accept:'text/html'},body:'mode=real'}),
  get:(game,cookie=auth)=>runtime.dispatchFetch(origin+path(game),{redirect:'manual',headers:{cookie,accept:'text/html'}}),
  session:(action,id,game,cookie=auth)=>runtime.dispatchFetch(origin+'/api/csa/play-session',{method:'POST',redirect:'manual',headers:{origin,cookie,referer:origin+path(game),'content-type':'application/json',...(action==='end'?{'x-play-exit':'explicit'}:{})},body:JSON.stringify({action,id})})};
}
