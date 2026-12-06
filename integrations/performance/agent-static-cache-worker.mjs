/**
 * SUPERWIN Agent: isolated static JS caching Worker, Dec 7 2026.
 *
 * Route (after QA): agentsystem.superwinn.net/assets/agent-reference-v2134.js
 * QA route:         agentsystem.superwinn.net/_qa/agent-static-cache-v1
 *
 * Delegates the immutable, public, unauthenticated JS asset to the original
 * "superwin-agent" Worker over service binding AGENT. All authenticated
 * API/login/wallet/deposit/withdrawal routes are still served by the original
 * Worker, without changing any source or account state.
 *
 * Guard: source bytes must match the SHA-256 observed from two different
 * anonymous requests to the current live Agent asset, preventing accidental
 * caching of login HTML or a changed/personalized payload.
 *
 * Fail-open for caching: if verification or storage fails, serve upstream
 * bytes rather than an error page or a stale/incompatible program.
 */
const ORIGIN='https://agentsystem.superwinn.net';
const ASSET='/assets/agent-reference-v2134.js';
const QA='/_qa/agent-static-cache-v1';
const ASSET_HASH='5771cd5ca0e55d90ad75007c9c9eef6c4a89f118e2017e8d82dbfc81308c2a93';
const TRUSTED_QUERY='?staff-agent=superwin-staff-agent-20261206-r6';
const PUBLIC_TTL=60;
const EXPIRY_HEADER='x-superwin-cache-expires';

function headerSafe(result){
  return result.status===200 &&
    /^application\/javascript(?:;|$)/i.test(result.headers.get('content-type')||'') &&
    !result.headers.has('set-cookie');
}
function responseWithHeaders(bytes,source,cacheState,ttl){
  const headers=new Headers(source.headers);
  headers.delete('set-cookie');
  headers.delete('content-length');
  headers.delete('content-encoding');
  headers.set('cache-control',ttl?'public, max-age='+PUBLIC_TTL:'private, no-store');
  if(ttl)headers.set(EXPIRY_HEADER,String(Date.now()+PUBLIC_TTL*1000));
  else headers.delete(EXPIRY_HEADER);
  headers.set('x-superwin-agent-static-cache',cacheState);
  headers.set('x-content-type-options','nosniff');
  return new Response(bytes,{status:source.status,headers});
}
async function sha256(buf){
  const digest=await crypto.subtle.digest('SHA-256',buf);
  return [...new Uint8Array(digest)].map(b=>b.toString(16).padStart(2,'0')).join('');
}
export default {
 async fetch(request,env,ctx){
  const url=new URL(request.url);
  if(url.pathname!==ASSET&&url.pathname!==QA)
    return env.AGENT?.fetch?.(request) ?? new Response('Service unavailable',{status:503});
  const originUrl=new URL(ASSET+url.search,ORIGIN);
  const upstream=(method='GET')=>env.AGENT.fetch(new Request(originUrl.href,{method}));
  if(!env.AGENT||typeof env.AGENT.fetch!=='function')
    return new Response('Service unavailable',{status:503});
  if(!['GET','HEAD'].includes(request.method) || (url.search && url.search!==TRUSTED_QUERY))
    return upstream(request.method);
  const isHead=request.method==='HEAD';
  const key=new Request(new URL(ASSET,ORIGIN).href,{method:'GET'});
  const cache=typeof caches!=='undefined'?caches.default:null;
  if(cache){
    try{
      const hit=await cache.match(key);
      if(hit&&Number(hit.headers.get(EXPIRY_HEADER))>Date.now()){
        const headers=new Headers(hit.headers);
        headers.set('cache-control','public, max-age='+PUBLIC_TTL);
        headers.set('x-superwin-agent-static-cache','HIT');
        return new Response(isHead?null:hit.body,{status:200,headers});
      }
    }catch{/* do not block Agent login when cache fails */}
  }
  const fetched=await upstream('GET');
  if(!headerSafe(fetched))return fetched;
  const bytes=await fetched.arrayBuffer();
  let integrity=false;
  try{integrity=(await sha256(bytes))===ASSET_HASH;}catch{}
  if(!integrity)return responseWithHeaders(bytes,fetched,'BYPASS',false);
  const delivered=responseWithHeaders(bytes,fetched,'MISS',true);
  if(cache&&ctx?.waitUntil)
    ctx.waitUntil(cache.put(key,delivered.clone()).catch(()=>{}));
  if(isHead)return new Response(null,{status:200,headers:delivered.headers});
  return delivered;
 }
};
