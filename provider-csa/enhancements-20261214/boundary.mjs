// Authenticate at the existing edge and again at the canonical wallet host.
// All original APIs and provider callbacks pass through unchanged.
export function enhancedBoundary(previous,{agent=false,fetcher=fetch}={}){
 const failure=(code,status)=>Response.json({error:code},{status,headers:{'cache-control':'private, no-store'}});
 return{...previous,async fetch(request,env,ctx){
  const u=new URL(request.url),path=u.pathname;
  const walletHistory=!agent&&path==='/api/csa/activity'&&u.searchParams.get('scope')==='wallet';
  if(!walletHistory&&!['/api/self-deposit','/api/control-center'].includes(path))return previous.fetch(request,env,ctx);
  if(walletHistory&&request.method!=='GET')return failure('METHOD_NOT_ALLOWED',405);
  if(!agent&&path==='/api/control-center')return failure('NOT_FOUND',404);
  if(!['GET','POST'].includes(request.method))return failure('METHOD_NOT_ALLOWED',405);
  if(request.method==='POST'&&request.headers.get('origin')!==u.origin)return failure('ORIGIN_NOT_ALLOWED',403);
  try{
   const headers=new Headers(request.headers);for(const k of['content-type','content-length','content-encoding','x-guard-content-length'])headers.delete(k);headers.set('accept','application/json');
   const me=await previous.fetch(new Request(u.origin+'/api/me',{headers}),env,ctx);if(!me.ok)return failure('LOGIN_REQUIRED',[401,403].includes(me.status)?me.status:503);
   const user=await me.json();if(user.status!=='active'||!(agent?['owner','agent']:['player']).includes(user.role))return failure('ACCESS_REQUIRED',403);
   let body;if(request.method==='POST'){
    if(!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type')||''))return failure('JSON_REQUIRED',415);
    const reader=request.body?.getReader();if(!reader)return failure('INVALID_REQUEST',400);const chunks=[];let size=0;try{for(;;){const r=await reader.read();if(r.done)break;size+=r.value.length;if(size>8192){await reader.cancel();return failure('REQUEST_TOO_LARGE',413);}chunks.push(r.value);}}finally{reader.releaseLock();}body=new Uint8Array(size);let offset=0;for(const chunk of chunks){body.set(chunk,offset);offset+=chunk.length;}
    if(agent){const gateHeaders=new Headers(request.headers);gateHeaders.set('x-guard-content-length',String(size));gateHeaders.delete('content-length');gateHeaders.delete('content-encoding');gateHeaders.set('origin','https://superwin-agent.apdiy61.workers.dev');const gate=await env.STUDIO_GAMES.fetch(new Request('https://gate/api/users',{method:'POST',headers:gateHeaders}));if(gate.status!==204)return gate;}
   }
   const origin=agent?'https://superwin-agent.apdiy61.workers.dev':u.origin;
   const result=await fetcher(new Request('https://superwin-csa-wallet-runtime-staging.up.railway.app'+path+u.search,{method:request.method,headers:{cookie:request.headers.get('cookie')||'',origin,'content-type':'application/json'},body,redirect:'manual',signal:AbortSignal.timeout(22000)}));
   if(result.status>=300&&result.status<400)return failure('SERVICE_UNAVAILABLE',503);
   return new Response(result.body,{status:result.status,headers:{'content-type':'application/json','cache-control':'private, no-store','x-content-type-options':'nosniff','x-superwin-feature':'verified-deposit-20261214'}});
  }catch{return failure('SERVICE_UNAVAILABLE_RETRY_SAME_REQUEST',503);}
 }};
}
