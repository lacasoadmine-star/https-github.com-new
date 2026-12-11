export function installManagementBoundary(previous,{fetcher=fetch}={}){
 const read=new Set(['/api/owner/directory','/api/owner/summary','/api/owner/payment-history','/api/owner/audit','/api/owner/transactions','/api/owner/performance','/api/owner/payment-records']);
 const origins=new Set(['https://agentsystem.superwinn.net','https://agent.superwinn.net','https://superwin-agent.apdiy61.workers.dev']);
 const error=(message,status)=>Response.json({error:message},{status,headers:{'cache-control':'private, no-store'}});
 return {...previous,async fetch(request,env,ctx){
  const u=new URL(request.url),review=u.pathname==='/api/owner-payment-review',access=u.pathname==='/api/owner/access';
  if(!read.has(u.pathname)&&!review&&!access)return previous.fetch(request,env,ctx);
  if(env.PORTAL!=='agent'||!origins.has(u.origin))return error('NOT_FOUND',404);
  if(!(read.has(u.pathname)?['GET']:review?['GET','POST']:['POST']).includes(request.method))return error('METHOD_NOT_ALLOWED',405);
  if(request.method==='POST'&&request.headers.get('origin')!==u.origin)return error('ORIGIN_NOT_ALLOWED',403);
  try{
   const identityHeaders=new Headers(request.headers);
   for(const name of ['content-type','content-length','content-encoding','x-guard-content-length'])identityHeaders.delete(name);
   identityHeaders.set('accept','application/json');
   const identity=await previous.fetch(new Request(u.origin+'/api/me',{headers:identityHeaders}),env,ctx);
   if(!identity.ok)return error('LOGIN_REQUIRED',[401,403].includes(identity.status)?identity.status:503);
   const user=await identity.json();if(user.status!=='active'||!(review?['owner','agent','cashier']:['owner']).includes(user.role))return error('OWNER_ACCESS_REQUIRED',403);
   const target=review?'/api/bt-management':u.pathname;
   const gateHeaders=new Headers(request.headers);
   gateHeaders.set('x-guard-content-length',gateHeaders.get('content-length')||'0');
   gateHeaders.delete('content-length');gateHeaders.delete('content-encoding');
   if(gateHeaders.get('origin')===u.origin)gateHeaders.set('origin','https://superwin-agent.apdiy61.workers.dev');
   const gate=await env.STUDIO_GAMES.fetch(new Request('https://gate'+target,{method:request.method,headers:gateHeaders}));
   if(gate.status!==204)return gate;
   let body;if(request.method==='POST'){
    if(!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type')||''))return error('JSON_REQUIRED',415);
    const reader=request.body?.getReader();if(!reader)return error('INVALID_REQUEST',400);const chunks=[];let size=0;
    try{for(;;){const r=await reader.read();if(r.done)break;size+=r.value.length;if(size>8192){await reader.cancel();return error('REQUEST_TOO_LARGE',413);}chunks.push(r.value);}}finally{reader.releaseLock();}
    body=new Uint8Array(size);let offset=0;for(const chunk of chunks){body.set(chunk,offset);offset+=chunk.length;}
   }
   const response=await fetcher(new Request('https://superwin-csa-wallet-runtime-staging.up.railway.app'+target+u.search,{method:request.method,headers:{cookie:request.headers.get('cookie')||'',origin:'https://superwin-agent.apdiy61.workers.dev','content-type':'application/json'},body,redirect:'manual',signal:AbortSignal.timeout(10000)}));
   if(response.status>=300&&response.status<400)return error('MANAGEMENT_UNAVAILABLE',503);
   return new Response(response.body,{status:response.status,headers:{'content-type':'application/json','cache-control':'private, no-store','x-content-type-options':'nosniff'}});
  }catch{return error('MANAGEMENT_UNAVAILABLE',503);}
 }};
}
