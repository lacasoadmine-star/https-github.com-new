// Add one Owner-only account endpoint outside the retained Agent Worker.
// Every existing request, including login and financial actions, passes through.
export function installOwnerAccountApi(previous,{fetcher=fetch}={}){
 const allowed=new Set(['https://superwin-agent.apdiy61.workers.dev','https://agent.superwinn.net','https://agentsystem.superwinn.net']);
 const json=(error,status)=>Response.json({error},{status,headers:{'cache-control':'private, no-store','x-content-type-options':'nosniff'}});
 return{...previous,async fetch(request,env,ctx){
  const url=new URL(request.url),overview=url.pathname==='/api/dashboard/overview',funding=url.pathname==='/api/owner-funding',account=url.pathname==='/api/owner/account',payments=url.pathname==='/api/bt-management',directory=url.pathname==='/api/owner/directory',scope=url.pathname==='/api/owner/payment-scope';if(!overview&&!funding&&!account&&!payments&&!directory&&!scope)return previous.fetch(request,env,ctx);
  if(env.PORTAL!=='agent'||!allowed.has(url.origin))return json('NOT_FOUND',404);
  if(!(overview||directory?['GET']:funding||payments?['GET','POST']:['POST']).includes(request.method))return json('METHOD_NOT_ALLOWED',405);
  if(!overview&&!directory&&!scope&&url.search||request.method==='POST'&&request.headers.get('origin')!==url.origin)return json('ORIGIN_NOT_ALLOWED',403);
  try{
   const h=new Headers(request.headers);for(const k of['content-type','content-length','content-encoding','x-guard-content-length'])h.delete(k);h.set('accept','application/json');
   const identity=await previous.fetch(new Request(url.origin+'/api/me',{headers:h}),env,ctx);
   if(!identity.ok)return json([401,403].includes(identity.status)?'LOGIN_REQUIRED':'ACCOUNT_CHECK_UNAVAILABLE',[401,403].includes(identity.status)?identity.status:503);
   const user=await identity.json();if(user?.role!=='owner'||user.status&&user.status!=='active')return json('OWNER_ACCESS_REQUIRED',403);
   const gateHeaders=new Headers(request.headers);gateHeaders.set('x-guard-content-length',gateHeaders.get('content-length')||'0');gateHeaders.delete('content-length');gateHeaders.delete('content-encoding');
   const gate=await env.STUDIO_GAMES.fetch(new Request('https://gate'+url.pathname,{method:request.method,headers:gateHeaders}));if(gate.status!==204)return gate;
   let body;
   if(request.method==='POST'){
    const reader=request.body?.getReader();if(!reader)return json('INVALID_ACCOUNT_REQUEST',400);const chunks=[];let size=0;
    try{for(;;){const{done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>8192){await reader.cancel();return json('REQUEST_TOO_LARGE',413);}chunks.push(value);}}finally{reader.releaseLock();}
    body=new Uint8Array(size);let offset=0;for(const part of chunks){body.set(part,offset);offset+=part.length;}
   }
   const headers=new Headers({'origin':'https://superwin-agent.apdiy61.workers.dev'});for(const k of['cookie','content-type'])if(request.headers.has(k))headers.set(k,request.headers.get(k));
   const response=await fetcher(new Request('https://superwin-csa-wallet-runtime-staging.up.railway.app'+url.pathname+(overview||directory||scope?url.search:''),{method:request.method,headers,body,redirect:'error',signal:AbortSignal.timeout(10000)}));
   if(response.status>=300&&response.status<400)return json('ACCOUNT_CHANGE_UNCONFIRMED',503);
   return new Response(response.body,{status:response.status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'private, no-store','x-content-type-options':'nosniff'}});
  }catch{return json('ACCOUNT_CHANGE_UNCONFIRMED',503);}
 }};
}
