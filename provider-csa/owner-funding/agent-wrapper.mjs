import {patchOwnerFundingUi} from './ui-patch.mjs';
const PATH='/api/owner-funding';
const ORIGIN='https://superwin-agent.apdiy61.workers.dev';
const AGENT_ORIGINS=new Set([ORIGIN,'https://agent.superwinn.net','https://agentsystem.superwinn.net']);
const BACKEND='https://superwin-csa-wallet-runtime-staging.up.railway.app';
const APP='/assets/agent-reference-v2134.js';
export function installOwnerFunding(previous,{fetchBackend=fetch}={}){
 return {...previous,async fetch(request,env,ctx){
  const url=new URL(request.url);
  if(url.pathname===PATH){
   if(env.PORTAL!=='agent'||!AGENT_ORIGINS.has(url.origin))return Response.json({error:'NOT_FOUND'},{status:404});
   if(!['GET','POST'].includes(request.method))return Response.json({error:'METHOD_NOT_ALLOWED'},{status:405});
   if(request.method==='POST'&&request.headers.get('origin')!==url.origin)return Response.json({error:'ORIGIN_NOT_ALLOWED'},{status:403});
   // Apply the same existing private origin/VPN/rate preflight as all Agent APIs.
   const headers=new Headers(request.headers);headers.set('x-guard-content-length',headers.get('content-length')||'0');headers.delete('content-length');headers.delete('content-encoding');
   const gate=await env.STUDIO_GAMES.fetch(new Request('https://gate'+PATH,{method:request.method,headers}));
   if(gate.status!==204)return gate;
   const outbound=new Headers();for(const key of ['cookie','origin','content-type'])if(request.headers.has(key))outbound.set(key,request.headers.get(key));
   if(outbound.get('origin')===url.origin)outbound.set('origin',ORIGIN);
   try{
    let body;
    if(request.method==='POST'){
     const reader=request.body?.getReader(),chunks=[];let length=0;
     if(reader)try{while(true){const {value,done}=await reader.read();if(done)break;length+=value.length;if(length>4096){await reader.cancel();return Response.json({error:'REQUEST_TOO_LARGE'},{status:413});}chunks.push(value);}}finally{reader.releaseLock();}
     body=new Uint8Array(length);let offset=0;for(const chunk of chunks){body.set(chunk,offset);offset+=chunk.length;}
    }
    const response=await fetchBackend(new Request(BACKEND+PATH,{method:request.method,headers:outbound,body,redirect:'manual',signal:AbortSignal.timeout(15000)}));
    if(response.status>=300&&response.status<400)throw Error('FUNDING_BACKEND_REDIRECT');
    return new Response(response.body,{status:response.status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'private, no-store','x-content-type-options':'nosniff'}});
   }catch{return Response.json({error:'Credit could not be confirmed. Retry the same request.'},{status:503,headers:{'cache-control':'no-store'}});}
  }
  const response=await previous.fetch(request,env,ctx);
  if(request.method!=='GET'||response.status!==200||!['/',APP].includes(url.pathname))return response;
  const headers=new Headers(response.headers);for(const key of ['content-length','content-encoding','etag','last-modified'])headers.delete(key);headers.set('cache-control','no-store');headers.set('x-owner-funding','1');
  const source=await response.text();
  const body=url.pathname===APP?patchOwnerFundingUi(source):source.replace(/(\/assets\/agent-reference-v2134\.js)(?:\?[^"']*)?/, '$1?owner-funding=20261203-r2');
  return new Response(body,{status:200,headers});
 }};
}
