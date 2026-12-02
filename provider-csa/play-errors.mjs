// Operator-only diagnostic in existing KV: no identity, contact, balance, cookie
// or launch URL is retained. It never changes an application response.
export function observePlayResponse(request,response,env,ctx){
 const path=new URL(request.url).pathname;
 if(!['/api/csa/play-context','/api/csa/launch'].includes(path)||path.endsWith('/launch')&&response.ok||!env.SSG_OFFICIAL_REFERENCES?.put)return;
 const task=(async()=>{
  const body=await response.clone().json(),offered=body?.error??body?.reason;
  if(typeof offered!=='string'||!offered)return;
  const code=/^[A-Z0-9_]{1,64}$/.test(offered)?offered:'GAME_CONNECTION_UNAVAILABLE';
  await env.SSG_OFFICIAL_REFERENCES.put('csa/last-play-error-v1',JSON.stringify({at:new Date().toISOString(),route:path.endsWith('/launch')?'launch':'play-context',status:response.status,code}),{expirationTtl:3600});
 })().catch(()=>{});
 if(typeof ctx?.waitUntil==='function')ctx.waitUntil(task);else return task;
}
