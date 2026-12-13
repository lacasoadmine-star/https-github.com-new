// Only the new Agent operation is routed here. Original portal requests and
// opaque financial bodies continue through the original Worker unchanged.
export function installAgentCreation(previous,{fetcher=fetch}={}){
 const origins=new Set(['https://agentsystem.superwinn.net','https://agent.superwinn.net','https://superwin-agent.apdiy61.workers.dev']);
 const json=(error,status)=>Response.json({error},{status,headers:{'cache-control':'private, no-store'}});
 return {...previous,async fetch(request,env,ctx){
  const url=new URL(request.url);if(url.pathname!=='/api/agent-creation')return previous.fetch(request,env,ctx);
  if(env.PORTAL!=='agent'||!origins.has(url.origin))return json('NOT_FOUND',404);
  if(!['GET','POST'].includes(request.method))return json('METHOD_NOT_ALLOWED',405);
  if(url.search)return json('INVALID_AGENT_REQUEST',400);
  if(request.method==='POST'&&request.headers.get('origin')!==url.origin)return json('ORIGIN_NOT_ALLOWED',403);
  try{
   const headers=new Headers(request.headers);for(const key of['content-type','content-length','content-encoding','x-guard-content-length'])headers.delete(key);headers.set('accept','application/json');
   const identity=await previous.fetch(new Request(url.origin+'/api/me',{headers}),env,ctx);
   if(!identity.ok)return json('LOGIN_REQUIRED',[401,403].includes(identity.status)?identity.status:503);
   const actor=await identity.json();if(actor.status!=='active'||!['owner','agent','cashier'].includes(actor.role))return json('AGENT_ACCESS_REQUIRED',403);
   let body;
   if(request.method==='POST'){
    if(!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type')||''))return json('JSON_REQUIRED',415);
    const reader=request.body?.getReader();if(!reader)return json('INVALID_AGENT_REQUEST',400);
    const chunks=[];let size=0;try{for(;;){const value=await reader.read();if(value.done)break;size+=value.value.length;if(size>4096){await reader.cancel();return json('REQUEST_TOO_LARGE',413);}chunks.push(value.value);}}finally{reader.releaseLock();}
    body=new Uint8Array(size);let at=0;for(const chunk of chunks){body.set(chunk,at);at+=chunk.length;}
    // Creation uses the existing users-mutation preflight for its origin,
    // network and rate policy; the backend owns the new hierarchy decision.
    const gateHeaders=new Headers(request.headers);
    gateHeaders.set('x-guard-content-length',String(body.byteLength));
    gateHeaders.delete('content-length');gateHeaders.delete('content-encoding');
    if(gateHeaders.get('origin')===url.origin)gateHeaders.set('origin','https://superwin-agent.apdiy61.workers.dev');
    const gate=await env.STUDIO_GAMES.fetch(new Request('https://gate/api/users',{method:'POST',headers:gateHeaders}));
    if(gate.status!==204)return gate;
   }
   const response=await fetcher(new Request('https://superwin-csa-wallet-runtime-staging.up.railway.app/api/agent-creation',{method:request.method,headers:{cookie:request.headers.get('cookie')||'',origin:'https://superwin-agent.apdiy61.workers.dev','content-type':'application/json'},body,redirect:'manual',signal:AbortSignal.timeout(12000)}));
   if(response.status>=300&&response.status<400)return json('AGENT_CREATION_UNAVAILABLE',503);
   return new Response(response.body,{status:response.status,headers:{'content-type':'application/json','cache-control':'private, no-store','x-content-type-options':'nosniff'}});
  }catch{return json('AGENT_CREATION_UNCONFIRMED',503);}
 }};
}
