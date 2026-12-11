// Isolated Workers/browser transport. No production account, balance or wager.
import assert from 'node:assert/strict';import{readdirSync,readFileSync}from'node:fs';import{join}from'node:path';import{fileURLToPath}from'node:url';
import{withSessionTransport}from'../railway-session-transport/transport.mjs';
const {Miniflare,convertV4MiniflareOptions}=await import(process.env.MINIFLARE_MODULE||'miniflare');
const root=process.env.CSA_PLAY_FIXTURE_MODULE_DIR||fileURLToPath(new URL('../releases/video-stability-20261209/',import.meta.url)),walk=p=>readdirSync(p,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(join(p,e.name)):[join(p,e.name)]),main=join(root,'stability-entry.mjs');
const modules=[main,...walk(root).filter(p=>p!==main&&p.endsWith('.mjs'))].map(path=>({type:'ESModule',path,contents:readFileSync(path,'utf8')}));
export const origin='https://superwinn.net',auth='sw_session='+'a'.repeat(64),gamePath='/games/csa_fixture';
export async function playFixture({failure=false,guest=false,fixtureOrigin=origin,heartbeatReply=null,healthReply=null,accountReply=null,demoGame=false,sessionResult={},withArchive=false,coordinated=false,extraGames=[],accountIdentity=()=> 'zplay_'+'1'.repeat(48)}={}){
 const origin=fixtureOrigin,providerUrl='https://api.casinosoftwareaggregator.com'+(new URL(origin).port?':'+new URL(origin).port:'')+'/play/isolated-native-token';
 const calls=[],launches=[],grants=new Map();let sequence=0;
 const capture=body=>{assert.equal(body.currency,'ETB');assert.match(body.player_id,/^(?:isolated-player|zplay_[a-f0-9]{48})$/);launches.push(body);};
 const options={workers:[{name:'video-play-fixture',modules,modulesRoot:root,compatibilityDate:'2026-12-01',compatibilityFlags:['global_fetch_strictly_public','fetch_redirect_error'],kvNamespaces:['SSG_OFFICIAL_REFERENCES'],...(coordinated?{durableObjects:{REQUEST_GUARD:{className:'RequestSecurity',useSQLite:true}}}:{}),bindings:{PORTAL:'player',PLAYER_ORIGIN:origin,CSA_WALLET_ORIGIN:'https://superwin-csa-wallet-runtime-staging.up.railway.app',CSA_KEY_ID:'isolated-key',CSA_SECRET:'isolated-provider-signature-secret',REQUEST_GUARD_SECRET:'isolated-internal-read-proof-secret-at-least-32-bytes'},outboundService:async request=>{
  const url=new URL(request.url);calls.push({method:request.method,host:url.hostname,path:url.pathname});
  if(url.hostname==='superwin-player.apdiy61.workers.dev')return guest?Response.json({authenticated:false},{status:401}):Response.json({authenticated:true});
  if(url.hostname==='superwin-csa-wallet-runtime-staging.up.railway.app'){
   if(request.headers.has('X-Superwin-Transport-Signature'))return withSessionTransport({fetch:()=>{throw Error('UNEXPECTED_TRANSPORT');}},{env:{CSA_KEY_ID:'isolated-key',CSA_SECRET:'isolated-provider-signature-secret'},log:()=>{},fetcher:async(target,init)=>{
    assert.equal(target,'https://api.casinosoftwareaggregator.com/v1/sessions');assert.equal(init.headers.cookie,undefined);calls.push({method:'POST',host:'api.casinosoftwareaggregator.com',path:'/v1/sessions'});
    const body=JSON.parse(init.body);capture(body);
    return failure?new Response('502 Bad Gateway PRIVATE_FIXTURE_TEXT',{status:502}):Response.json({currency:'ETB',player_id:body.player_id,demo:false,launch_url:providerUrl,...sessionResult});
   }}).fetch(request);
   if(url.pathname==='/health')return healthReply?healthReply():Response.json({service:'superwin-csa-wallet',currency:'ETB',walletReady:true});
   assert.equal(url.pathname,'/api/csa/play-session');const body=await request.json(),login=request.headers.get('cookie')?.match(/sw_session=([a-f0-9]{64})/)?.[1];calls.push({action:body.action});
   if(!login)return Response.json({error:'PLAYER_LOGIN_REQUIRED'},{status:401});
   if(body.action==='create'){const id=String(++sequence).padStart(8,'0')+'-1111-4111-8111-111111111111';grants.set(id,{login,gameId:body.game_id,state:'pending'});return Response.json({id});}
   const grant=grants.get(body.id);if(!grant||grant.login!==login)return Response.json({error:'PLAY_SESSION_EXPIRED'},{status:410});
   if(body.action==='open'&&grant.state==='pending'){for(const g of grants.values())if(g!==grant&&g.login===login&&g.state==='active')g.state='ended';grant.state='active';return Response.json({game_id:grant.gameId,player_id:extraGames.length?'nw_s_'+body.id.replaceAll('-',''):'isolated-player',account_player_id:accountIdentity(login),email:'fixture@example.test',phone:'+251911000000',country:'ET'});}
   if(body.action==='heartbeat'&&grant.state==='active'&&heartbeatReply)return heartbeatReply();
   if(body.action==='heartbeat'&&grant.state==='active')return Response.json({active:true,expires:Date.now()+3600000});
   if(body.action==='end'){grant.state='ended';return Response.json({ended:true});}
   return Response.json({error:'PLAY_SESSION_EXPIRED'},{status:410});
  }
  assert.equal(url.hostname,'api.casinosoftwareaggregator.com');
  if(url.pathname==='/v1/account'){
   assert.equal(request.headers.get('cookie'),null);
   return accountReply?accountReply():Response.json({status:'active',credit:202,wallet_url:origin+'/api/csa/wallet'});
  }
  assert.equal(url.pathname,'/v1/sessions');assert.equal(request.headers.get('cookie'),null);assert.match(request.headers.get('x-signature'),/^[a-f0-9]{64}$/);
  const body=await request.json();capture(body);
  return failure?new Response('502 Bad Gateway PRIVATE_FIXTURE_TEXT',{status:502}):Response.json({currency:'ETB',player_id:body.player_id,demo:false,launch_url:providerUrl,...sessionResult});
 }}]};
 const runtime=new Miniflare(convertV4MiniflareOptions?convertV4MiniflareOptions(options):options);
 try{await runtime.ready;const kv=await runtime.getKVNamespace('SSG_OFFICIAL_REFERENCES');
 if(withArchive){
   const archive=JSON.parse(readFileSync(new URL('../catalog-snapshot.json',import.meta.url)));
   archive.games[0]={...archive.games[0],game_id:'fixture',name:'Original fixture',studio:'smartsoft',studio_name:'SmartSoft'};
   await kv.put('csa/catalog-before-19273ad-20261209',JSON.stringify(archive));
 }
 await kv.put('csa/catalog-v1',JSON.stringify({games:[{game_id:'fixture',name:'Original fixture',demo:demoGame,studio:'smartsoft',category:'slots',images:{}},...extraGames],studios:[]}));}catch(error){await runtime.dispose();throw error;}
 return{runtime,calls,launches,grants,play:()=>runtime.dispatchFetch(origin+gamePath,{method:'POST',redirect:'manual',headers:{origin,cookie:auth,'content-type':'application/x-www-form-urlencoded','user-agent':'Android Mobile',accept:'text/html'},body:'mode=real'})};
}
