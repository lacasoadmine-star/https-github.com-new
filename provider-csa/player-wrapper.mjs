// Keep the large historical module package intact. Presentation work runs on its service binding.
import {officialWalletPath} from './server/route-contract.mjs';
import {nativeOutcomePath} from './official-only.mjs';
const portalOrigins=Object.freeze({player:'https://superwin-player.apdiy61.workers.dev',agent:'https://superwin-agent.apdiy61.workers.dev'});
const portalAliases=Object.freeze({
 player:Object.freeze(['https://superwinn.net','https://www.superwinn.net','https://play.superwinn.net']),
 agent:Object.freeze(['https://agent.superwinn.net','https://agentsystem.superwinn.net'])
});
const brandedOrigins=Object.freeze({player:'https://superwinn.net',agent:'https://agentsystem.superwinn.net'});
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
