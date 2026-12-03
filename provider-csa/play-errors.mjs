// Operator-only diagnostic in existing KV: no identity, contact, balance, cookie
// or launch URL is retained. It never changes an application response.
export function observePlayResponse(request,response,env,ctx){
 const path=new URL(request.url).pathname;
 if(request.method==='GET'&&/^\/games\/csa_[a-z0-9_-]+\/?$/.test(path)&&response.ok&&response.headers.get('x-csa-play-mode')==='real-etb'&&env.SSG_OFFICIAL_REFERENCES?.put){
  const task=env.SSG_OFFICIAL_REFERENCES.put('csa/last-play-result-v1',JSON.stringify({at:new Date().toISOString(),route:'game-navigation',status:response.status,code:'ETB_SESSION_EMBEDDED'}),{expirationTtl:3600}).catch(()=>{});
  if(typeof ctx?.waitUntil==='function')ctx.waitUntil(task);else return task;return;
 }
 if(request.method==='GET'&&/^\/games\/csa_[a-z0-9_-]+\/?$/.test(path)&&response.status===303&&env.SSG_OFFICIAL_REFERENCES?.put){
  let target;try{target=new URL(response.headers.get('location'));}catch{return;}
  if(target.protocol!=='https:'||target.hostname!=='api.casinosoftwareaggregator.com'||target.username||target.password)return;
  const task=env.SSG_OFFICIAL_REFERENCES.put('csa/last-play-result-v1',JSON.stringify({at:new Date().toISOString(),route:'game-navigation',status:303,code:'ETB_SESSION_REDIRECTED'}),{expirationTtl:3600}).catch(()=>{});
  if(typeof ctx?.waitUntil==='function')ctx.waitUntil(task);else return task;return;
 }
 if(!['/api/csa/play-context','/api/csa/launch'].includes(path)||!env.SSG_OFFICIAL_REFERENCES?.put)return;
 const task=(async()=>{
  const body=await response.clone().json(),offered=body?.error??body?.reason;
  if(path.endsWith('/launch')&&response.ok&&body?.demo===false&&body?.currency==='ETB'){
   await env.SSG_OFFICIAL_REFERENCES.put('csa/last-play-result-v1',JSON.stringify({at:new Date().toISOString(),route:'launch',status:response.status,code:'ETB_SESSION_CREATED',...(typeof body.phone_only==='boolean'?{phoneOnly:body.phone_only}:{})}),{expirationTtl:3600});return;
  }
  if(typeof offered!=='string'||!offered)return;
  const code=/^[A-Z0-9_]{1,64}$/.test(offered)?offered:'GAME_CONNECTION_UNAVAILABLE';
  // Anonymous checks and obsolete demo requests must not overwrite the actual
  // signed-in launch result while the owner is testing the original account.
  if(['PLAYER_LOGIN_REQUIRED','ACTIVE_PLAYER_SESSION_REQUIRED','REAL_PLAY_REQUIRED'].includes(code))return;
  const missing=code==='PLAYER_CONTACT_REQUIRED'&&Array.isArray(body.missing)?[...new Set(body.missing.filter(k=>['email','phone'].includes(k)))]:[];
  const record=JSON.stringify({at:new Date().toISOString(),route:path.endsWith('/launch')?'launch':'play-context',status:response.status,code,...(missing.length?{missing}:{})});
  await env.SSG_OFFICIAL_REFERENCES.put('csa/last-play-error-v1',record,{expirationTtl:3600});
  await env.SSG_OFFICIAL_REFERENCES.put('csa/last-play-result-v1',record,{expirationTtl:3600});
 })().catch(()=>{});
 if(typeof ctx?.waitUntil==='function')ctx.waitUntil(task);else return task;
}
