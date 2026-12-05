// Exact behavior of the active 1,118-byte csar1/player-wrapper.mjs, with only
// official wallet delegation and retired native outcome blocking added.
// Do not switch original origins, logins, assets or dashboard renderers here.
import{officialWalletPath}from'../server/route-contract.mjs';
import{nativeOutcomePath}from'../official-only.mjs';
import{atomicBridge}from'../player-wrapper.mjs';
export function installStudioGames(previous,{fetchBackend=fetch}={}){return{...previous,async fetch(request,env,ctx){
 const path=new URL(request.url).pathname,service=env.STUDIO_GAMES;
 if(env.PORTAL==='player'){const atomic=await atomicBridge(request,env,{fetcher:fetchBackend});if(atomic)return atomic;}
 if(env.PORTAL==='player'&&['GET','HEAD'].includes(request.method)&&/^\/games\/(?!csa_)/.test(path))return Response.redirect(new URL('/?view=games',request.url).href,302);
 if(env.PORTAL==='player'&&nativeOutcomePath(path))return Response.json({status:'ERROR',error:'OFFICIAL_PROVIDER_REQUIRED'},{status:410,headers:{'cache-control':'private, no-store'}});
 if(env.PORTAL==='player'&&officialWalletPath(path))return service.fetch(request);
 if(/^\/api\/(?:agent-withdrawal-(?:request|lookup|settle)|withdrawal-code-ticket)$/.test(path)||env.PORTAL==='player'&&(/^\/api\/(?:history$|csa\/)/.test(path)||/^\/(?:csa-assets-r[23]\/|games\/csa_|provider-games(?:\/|$))/.test(path)))return service.fetch(request);
 if(path==='/'||/^\/(api|games)\//.test(path)){
  const headers=new Headers(request.headers);headers.set('x-guard-content-length',headers.get('content-length')||'0');headers.delete('content-length');headers.delete('content-encoding');
  const checked=await service.fetch(new Request('https://gate'+path,{method:request.method,headers}));if(checked.status!==204)return checked;
 }
 const response=await previous.fetch(request,env,ctx);
 if(request.method==='GET'&&response.status===200&&(path==='/'||path==='/assets/agent-reference-v2134.js'||/^\/zplay-player-20261119-play-now-r1\/(?:lobby|player-app)\.mjs$/.test(path)))try{
  const headers=new Headers(response.headers);headers.delete('content-length');headers.delete('content-encoding');
  const patched=await service.fetch(new Request(new URL('/_csa/presentation?path='+path,request.url),{method:'POST',headers,body:await response.clone().text()}));if(patched.ok)return patched;
 }catch{}
 return response;
}};}
