// This route provides staff with read-only accounting records. All original
// operations continue through the prior Worker with the original request.
export function installFinanceBoundary(previous,{fetcher=fetch}={}){
 const origins=new Set(['https://agentsystem.superwinn.net','https://agent.superwinn.net','https://superwin-agent.apdiy61.workers.dev']);
 const fail=(error,status)=>Response.json({error},{status,headers:{'cache-control':'private, no-store'}});
 return {...previous,async fetch(request,env,ctx){
  const url=new URL(request.url);
  if(url.pathname!=='/api/management-finance')return previous.fetch(request,env,ctx);
  if(env.PORTAL!=='agent'||!origins.has(url.origin))return fail('NOT_FOUND',404);
  if(request.method!=='GET')return fail('METHOD_NOT_ALLOWED',405);
  try{
   const headers=new Headers(request.headers);
   for(const key of ['content-type','content-length','content-encoding','x-guard-content-length'])headers.delete(key);
   headers.set('accept','application/json');
   const identity=await previous.fetch(new Request(url.origin+'/api/me',{headers}),env,ctx);
   if(!identity.ok)return fail('LOGIN_REQUIRED',[401,403].includes(identity.status)?identity.status:503);
   const user=await identity.json();
   if(user.status!=='active'||!['owner','agent','cashier'].includes(user.role))return fail('STAFF_ACCESS_REQUIRED',403);
   const response=await fetcher(new Request('https://superwin-csa-wallet-runtime-staging.up.railway.app'+url.pathname+url.search,{headers:{cookie:request.headers.get('cookie')||'',accept:'application/json'},redirect:'manual',signal:AbortSignal.timeout(15000)}));
   if(response.status>=300&&response.status<400)return fail('FINANCE_UNAVAILABLE',503);
   return new Response(response.body,{status:response.status,headers:{'content-type':'application/json','cache-control':'private, no-store','x-content-type-options':'nosniff'}});
  }catch{return fail('FINANCE_UNAVAILABLE',503);}
 }};
}
