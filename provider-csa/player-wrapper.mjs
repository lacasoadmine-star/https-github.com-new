// Keep the large historical module package intact. Presentation work runs on its service binding.
import {officialWalletPath} from './server/route-contract.mjs';
import {nativeOutcomePath} from './official-only.mjs';
const portalOrigins=/* @__PURE__ */Object.freeze({player:'https://superwin-player.apdiy61.workers.dev',agent:'https://superwin-agent.apdiy61.workers.dev'});
const portalAliases=/* @__PURE__ */Object.freeze({
 player:Object.freeze(['https://nextwin.superwinn.net','https://superwinn.net','https://www.superwinn.net','https://play.superwinn.net']),
 agent:Object.freeze(['https://agent.superwinn.net','https://agentsystem.superwinn.net'])
});
const brandedOrigins=/* @__PURE__ */Object.freeze({player:'https://superwinn.net',agent:'https://agentsystem.superwinn.net'});
const atomicPaths=new Set(['/operations','/api/local/spin','/api/local/batch-sim','/api/local/players/policy-sync','/api/local/metrics','/api/local/session','/api/withdrawals','/api/dashboard/overview']);
export async function atomicBridge(request,env,{fetcher=fetch}={}){
 const url=new URL(request.url),callback=/^\/api\/official\/callback\/(debit|credit|rollback|cancel)$/.test(url.pathname);
 if(!atomicPaths.has(url.pathname)&&!callback)return null;
 const get=['/operations','/api/local/metrics','/api/local/session','/api/dashboard/overview'].includes(url.pathname);
 if(request.method!==(get?'GET':'POST'))return Response.json({error:'METHOD_NOT_ALLOWED'},{status:405});
 const canonical=canonicalPortalRequest(request,env.PORTAL);
 if(!callback){const h=new Headers(canonical.headers);h.set('x-guard-content-length',h.get('content-length')||'0');h.delete('content-length');h.delete('content-encoding');const gate=await env.STUDIO_GAMES.fetch(new Request('https://gate'+url.pathname,{method:request.method,headers:h}));if(gate.status!==204)return gate;
  if(!get&&request.headers.get('origin')!==url.origin)return Response.json({error:'ORIGIN_NOT_ALLOWED'},{status:403});}
 const headers=new Headers();for(const name of ['cookie','origin','content-type',...(callback?['x-csa-key-id','x-csa-timestamp','x-csa-signature']:[])])if(canonical.headers.has(name))headers.set(name,canonical.headers.get(name));
 try{
  let body;if(!get){const reader=canonical.body?.getReader(),chunks=[];let size=0;if(reader)try{while(true){const {value,done}=await reader.read();if(done)break;size+=value.length;if(size>(callback?65536:8192)){await reader.cancel();return Response.json({error:'BODY_TOO_LARGE'},{status:413});}chunks.push(value);}}finally{reader.releaseLock();}body=new Uint8Array(size);let at=0;for(const chunk of chunks){body.set(chunk,at);at+=chunk.length;}}
  const result=await fetcher('https://superwin-csa-wallet-runtime-staging.up.railway.app'+url.pathname+url.search,{method:request.method,headers,body,redirect:'manual',signal:AbortSignal.timeout(12000)});
  if(result.status>=300&&result.status<400)throw Error('ATOMIC_REDIRECT');
  const out=new Headers({'content-type':url.pathname==='/operations'?'text/html; charset=utf-8':'application/json; charset=utf-8','cache-control':'private, no-store','x-content-type-options':'nosniff'});if(result.headers.has('content-security-policy'))out.set('content-security-policy',result.headers.get('content-security-policy'));
  return new Response(result.body,{status:result.status,headers:out});
 }catch{return Response.json({error:'ATOMIC_SERVICE_UNAVAILABLE'},{status:503});}
}
export function canonicalPortalRequest(request,portal){
 const url=new URL(request.url),canonical=portalOrigins[portal];
 if(!canonical||!portalAliases[portal].includes(url.origin))return request;
 const headers=new Headers(request.headers);
 // Only the actual incoming same-origin browser origin receives the alias.
 // Foreign and other-portal origins keep their original rejection behavior.
 if(headers.get('origin')===url.origin)headers.set('origin',canonical);
 return new Request(new Request(canonical+url.pathname+url.search+url.hash,request),{headers});
}
function brandedRedirectResponse(response,request,portal){
 const incoming=new URL(request.url),canonical=portalOrigins[portal];
 if(!canonical||!portalAliases[portal].includes(incoming.origin)||response.status<300||response.status>=400)return response;
 const location=response.headers.get('location');if(!location)return response;
 let target;try{target=new URL(location,incoming);}catch{return response;}
 if(target.username||target.password||target.origin!==canonical&&!portalAliases[portal].includes(target.origin)||target.origin===incoming.origin)return response;
 const headers=new Headers(response.headers);headers.set('location',incoming.origin+target.pathname+target.search+target.hash);
 return new Response(response.body,{status:response.status,statusText:response.statusText,headers});
}
// Wire this only at the public portal boundary, outside service-binding calls.
export function brandedPortalRedirect(request,portal){
 const url=new URL(request.url);
 if(!['GET','HEAD'].includes(request.method)||url.origin!==portalOrigins[portal]||!(url.pathname==='/'||url.pathname.startsWith('/games/')))return null;
 return Response.redirect(brandedOrigins[portal]+url.pathname+url.search+url.hash,302);
}
export function installStudioGames(previous){
 return {...previous,async fetch(request,env,ctx){
  const path=new URL(request.url).pathname,service=env.STUDIO_GAMES;
  if(env.PORTAL==='player'){const atomic=await atomicBridge(request,env);if(atomic)return atomic;}
  if(env.PORTAL==='player'&&['GET','HEAD'].includes(request.method)&&/^\/games\/(?!csa_)/.test(path))return Response.redirect(new URL('/?view=games',request.url).href,302);
  if(env.PORTAL==='player'&&nativeOutcomePath(path))return Response.json({status:'ERROR',error:'OFFICIAL_PROVIDER_REQUIRED'},{status:410,headers:{'cache-control':'private, no-store'}});
  if(env.PORTAL==='player'&&officialWalletPath(path))return service.fetch(request);
  if(/^\/api\/(?:agent-withdrawal-(?:request|lookup|settle)|withdrawal-code-ticket)$/.test(path)||env.PORTAL==='player'&&(/^\/api\/(?:history$|csa\/)/.test(path)||/^\/(?:csa-assets-r[23]\/|games\/csa_|provider-games(?:\/|$))/.test(path)))return service.fetch(request);
  const canonical=canonicalPortalRequest(request,env.PORTAL);
  if(path==='/'||/^\/(api|games)\//.test(path)){
   const headers=new Headers(canonical.headers);headers.set('x-guard-content-length',headers.get('content-length')||'0');headers.delete('content-length');headers.delete('content-encoding');
   const checked=await service.fetch(new Request('https://gate'+path,{method:request.method,headers}));if(checked.status!==204)return checked;
  }
  const response=brandedRedirectResponse(await previous.fetch(canonical,env,ctx),request,env.PORTAL);
  if(request.method==='GET'&&response.status===200&&(path==='/'||path==='/assets/agent-reference-v2134.js'||/^\/zplay-player-20261119-play-now-r1\/(?:lobby|player-app)\.mjs$/.test(path))){
   try{const headers=new Headers(response.headers);headers.delete('content-length');headers.delete('content-encoding');const patched=await service.fetch(new Request(new URL('/_csa/presentation?path='+path,request.url),{method:'POST',headers,body:await response.clone().text()}));if(patched.ok)return patched;}catch{}
  }
  return response;
 }};
}
