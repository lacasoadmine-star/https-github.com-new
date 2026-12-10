// Capacity ceilings for authenticated Players; individual and password limits stay intact.
export const SHARED_PLAYER_BUDGET=2400000,IDENTITY_PROBE_BUDGET=24000;
// This gate is invoked only through the site's private Provider service binding.
// It does not authenticate players or authorize any wallet movement.
import {officialCallback} from '../server/route-contract.mjs';
const textEncoder=new TextEncoder();
export const CALLBACK_PATH='/api/csa/wallet';
export const ALLOWED_ORIGINS=Object.freeze([
 'https://superwin-player.apdiy61.workers.dev','https://superwin-agent.apdiy61.workers.dev',
 'https://superwinn.net','https://www.superwinn.net',
 'https://play.superwinn.net','https://nextwin.superwinn.net','https://agent.superwinn.net','https://agentsystem.superwinn.net'
]);
const safeMethods=new Set(['GET','HEAD','OPTIONS']);
const httpMethods=new Set(['GET','HEAD','POST','PUT','PATCH','DELETE','OPTIONS']);
const proxyNames=new Set(['vpn','tor','anonymizer','open_proxies','open_proxy','proxy']);
const abuseNames=new Set(['malware','botnetcc']);
const internalPaths=new Set(['/api/me','/api/machine-session']);
const internalTime='x-superwin-internal-read-time',internalProof='x-superwin-internal-read-proof';
const messages={
 VPN_OR_PROXY_NOT_ALLOWED:['Connection restricted','Turn off your VPN or proxy, then reconnect.'],
 NETWORK_REPUTATION_BLOCKED:['Connection restricted','This network has been identified as a source of harmful traffic. Use another connection.'],
 NETWORK_CHECK_UNAVAILABLE:['Connection paused','Your request could not be completed. Please reconnect.'],
 REQUEST_RATE_LIMIT:['Too many requests','Please wait a moment before continuing.'],
 ORIGIN_NOT_ALLOWED:['Request not allowed','Open the site from its official address.'],
 METHOD_NOT_ALLOWED:['Request not allowed','This request method is not supported.'],
 BODY_TOO_LARGE:['Request too large','Reduce the request size and try again.'],
 INVALID_REQUEST:['Invalid request','Please reopen the page and try again.'],
};
export const publicDocument=(path,method)=>['GET','HEAD'].includes(method)&&(path==='/'||/^\/games\/[a-zA-Z0-9_-]+\/?$/.test(path));
export function normalizeIp(value){
 if(typeof value!=='string'||value.length>64||value.trim()!==value||/[\s%,/\\]/.test(value))return null;
 if(value.includes(':')){try{const u=new URL('https://['+value+']/');return u.hostname.slice(1,-1).toLowerCase();}catch{return null;}}
 const pieces=value.split('.');if(pieces.length!==4||pieces.some(p=>!/^\d{1,3}$/.test(p)||String(Number(p))!==p||Number(p)>255))return null;
 return pieces.join('.');
}
async function guardMac(secret,message){
 if(typeof secret!=='string'||textEncoder.encode(secret).length<32)throw Error('REQUEST_GUARD_CONFIGURATION_REQUIRED');
 const key=await crypto.subtle.importKey('raw',textEncoder.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const digest=new Uint8Array(await crypto.subtle.sign('HMAC',key,textEncoder.encode(message)));
 return Array.from(digest,n=>n.toString(16).padStart(2,'0')).join('');
}
export const networkIdentity=(secret,ip)=>guardMac(secret,'superwin-network-v1\0'+ip);
async function internalMessage(request,timestamp){
 const cookie=new Uint8Array(await crypto.subtle.digest('SHA-256',textEncoder.encode(request.headers.get('cookie')||'')));
 const hash=Array.from(cookie,n=>n.toString(16).padStart(2,'0')).join('');
 return JSON.stringify(['superwin-internal-read-v1',timestamp,'GET',new URL(request.url).pathname,hash]);
}
export async function internalReadRequest(request,env,{now=Date.now}={}){
 const url=new URL(request.url);if(request.method!=='GET'||!internalPaths.has(url.pathname)||url.search)throw Error('INTERNAL_GUARD_PATH_NOT_ALLOWED');
 const timestamp=String(Math.floor(now()/1000)),headers=new Headers(request.headers);
 headers.set(internalTime,timestamp);headers.set(internalProof,await guardMac(env.REQUEST_GUARD_SECRET,await internalMessage(request,timestamp)));
 return new Request(request,{headers});
}
export async function verifyInternalRead(request,env,{now=Date.now}={}){
 const url=new URL(request.url);if(request.method!=='GET'||!internalPaths.has(url.pathname)||url.search)return false;
 const timestamp=request.headers.get(internalTime)||'',proof=request.headers.get(internalProof)||'';
 if(!/^\d{10,12}$/.test(timestamp)||!(/^[a-f0-9]{64}$/.test(proof))||Math.abs(now()/1000-Number(timestamp))>30)return false;
 try{const expected=await guardMac(env.REQUEST_GUARD_SECRET,await internalMessage(request,timestamp));let different=0;for(let i=0;i<64;i++)different|=proof.charCodeAt(i)^expected.charCodeAt(i);return different===0;}catch{return false;}
}
export function callbackExempt(path,method,env={}){
 if(method!=='POST')return false;if(path===CALLBACK_PATH||officialCallback(path))return true;
 let extra;try{extra=JSON.parse(env.REQUEST_GUARD_CALLBACK_PATHS||'[]');}catch{return false;}
 return Array.isArray(extra)&&extra.some(item=>typeof item==='string'&&item===path&&/^\/api\/[a-zA-Z0-9/_-]+$/.test(item));
}
function reject(request,{status,error,retryAfter}){
 const headers=new Headers({'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'"});
 if(retryAfter)headers.set('Retry-After',String(retryAfter));
 const [title,message]=messages[error]||messages.NETWORK_CHECK_UNAVAILABLE;
 if(new URL(request.url).pathname.startsWith('/api/')||!request.headers.get('accept')?.includes('text/html')){
  headers.set('Content-Type','application/json; charset=utf-8');return new Response(JSON.stringify({error,message}),{status,headers});
 }
 headers.set('Content-Type','text/html; charset=utf-8');
 return new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} · Superwinn.net</title><style>body{margin:0;background:#071321;color:#edf5fc;font:16px Arial,sans-serif;display:grid;min-height:100dvh;place-items:center}main{max-width:28rem;padding:32px;line-height:1.6}h1{font-size:24px}a{display:inline-block;background:#45d9bd;color:#052a2d;padding:12px 20px;border-radius:10px;font-weight:bold;text-decoration:none}</style><main><h1>${title}</h1><p>${message}</p><a href="/">Return to Superwinn.net</a></main></html>`,{status,headers});
}
export function requestClass(path,method){
 if(!safeMethods.has(method)&&/^\/api\/(?:auth\/)?(?:login|register|sign-in|signup|forgot-password|reset-password)(?:\/|$)/.test(path))return 'auth';
 return safeMethods.has(method)?'read':'write';
}
// Only a server-confirmed Player can receive a separate shared-network budget.
// Cached confirmation affects rate fairness only; every protected handler still
// checks its original session, role, account state and financial permissions.
const rateScopes=new WeakMap();
export function gameTraffic(path,method){
 return (method==='GET'||method==='POST') && (/^\/games\/csa_[a-z0-9_-]{1,64}\/?$/.test(path) ||
   ['/api/csa/launch','/api/csa/play-session','/api/csa/play-context','/api/csa/play-exit'].includes(path));
}
async function confirmedPlayerScope(request,env,guard,{fetcher,now}){
 const token=request.headers.get('cookie')?.match(/(?:^|;\s*)sw_session=([a-f0-9]{64})(?:;|$)/)?.[1];
 if(!token||!gameTraffic(new URL(request.url).pathname,request.method)&&!/(?:^|;\s*)__Host-zplay_presence=[^;]{1,1024}(?:;|$)/.test(request.headers.get('cookie')||''))return null;
 const key=await guardMac(env.REQUEST_GUARD_SECRET,'superwin-rate-session-v1\0'+token);
 let cache=rateScopes.get(env);if(!cache){cache=new Map();rateScopes.set(env,cache);}
 const at=now(),old=cache.get(key);if(old&&old.until>at)return old.promise;
 for(const [id,row] of cache)if(row.until<=at)cache.delete(id);
 if(cache.size>=4096)return null;
 const promise=(async()=>{
  try{
   if(!await guard.reservePlayerProbe())return null;
   const q=new Request('https://superwin-player.apdiy61.workers.dev/api/me',{headers:{accept:'application/json',cookie:request.headers.get('cookie')}});
   const r=await fetcher(await internalReadRequest(q,env,{now}),{redirect:'error',signal:AbortSignal.timeout(2500)});
   if(!r.ok)return null;
   const value=await r.json(),user=value?.user||value;
   if(user?.role!=='player'||user.status!=='active'||typeof user.id!=='string'||!user.id||user.id.length>256)return null;
   return guardMac(env.REQUEST_GUARD_SECRET,'superwin-rate-player-v1\0'+user.id);
  }catch{return null;}
 })();
 cache.set(key,{until:at+60000,promise});
 const scope=await promise;if(!scope&&cache.get(key)?.promise===promise)cache.delete(key);
 return scope;
}
export async function handleRequestGate(request,env,{fetcher=fetch,now=Date.now}={}){
 const url=new URL(request.url),path=url.pathname,method=request.method.toUpperCase();
 if(callbackExempt(path,method,env))return new Response(null,{status:204});
 if(await verifyInternalRead(request,env))return new Response(null,{status:204});
 const block=(status,error,retryAfter)=>reject(request,{status,error,retryAfter});
 if(!httpMethods.has(method))return block(405,'METHOD_NOT_ALLOWED');
 const origin=request.headers.get('origin');
 if(!safeMethods.has(method)){
  if(origin&&!ALLOWED_ORIGINS.includes(origin))return block(403,'ORIGIN_NOT_ALLOWED');
  if(!origin&&request.headers.get('sec-fetch-site')==='cross-site')return block(403,'ORIGIN_NOT_ALLOWED');
  const declared=url.hostname==='gate'?(request.headers.get('x-guard-content-length')??request.headers.get('content-length')):request.headers.get('content-length');
  const limit=requestClass(path,method)==='auth'?16384:path==='/api/csa/launch'?4096:2097152;
  if(declared!==null&&(!/^\d+$/.test(declared)||Number(declared)>Number.MAX_SAFE_INTEGER))return block(400,'INVALID_REQUEST');
  if(declared!==null&&Number(declared)>limit)return block(413,'BODY_TOO_LARGE');
 }
 const ip=normalizeIp(request.headers.get('cf-connecting-ip'));
 // The public HTML shell has no wallet/session authority. It must still render
 // during an infrastructure outage; API/auth/mutations remain guarded below.
 const unavailable=()=>publicDocument(path,method)?new Response(null,{status:204}):block(503,'NETWORK_CHECK_UNAVAILABLE',5);
 if(!ip||!env.REQUEST_GUARD?.getByName)return unavailable();
 try{
  const identity=await networkIdentity(env.REQUEST_GUARD_SECRET,ip);
  const guard=env.REQUEST_GUARD.getByName('network:'+identity);
  const play=gameTraffic(path,method);
  const player=play?await confirmedPlayerScope(request,env,guard,{fetcher,now}):null;
  let result;
  if(player){
   try{
    const playerGuard=env.REQUEST_GUARD.getByName('game-player:'+player);
    const quota=await playerGuard.gameRate({path,method});
    result=quota?.status===204?await guard.checkReputation({ip,path,method}):quota;
   }catch(error){
    // An older object can still receive requests while a release propagates.
    // Use the preceding verified-player policy only for a missing RPC method.
    if(!/no such method|does not implement|does not exist|not a function/i.test(String(error?.message)))throw error;
    result=await guard.check({ip,path,method,scope:player});
   }
  }else result=await guard.check({ip,path,method});
  if(!play&&result?.status===429&&requestClass(path,method)!=='auth'){
   const scope=await confirmedPlayerScope(request,env,guard,{fetcher,now});
   if(scope)result=await guard.check({ip,path,method,scope});
  }
  if(result?.status===204)return new Response(null,{status:204});
  if(result?.status!==403&&result?.status!==429)return unavailable();
  return reject(request,{status:result.status,error:result.error||'NETWORK_CHECK_UNAVAILABLE',retryAfter:result.retryAfter});
 }catch{return unavailable();}
}
const name=value=>String(value).trim().toLowerCase().replace(/[\s-]+/g,'_');
export function classifyIntel(data,ip){
 if(!data?.success||!Array.isArray(data.result))throw Error('INTEL_RESPONSE_INVALID');
 const rows=data.result.filter(row=>normalizeIp(row?.ip)===ip);if(rows.length!==1)throw Error('INTEL_IP_NOT_CONFIRMED');
 const row=rows[0],categories=new Set();
 for(const collection of[row.ip_lists,row.risk_types,row.risk_type]){
  if(collection===null||collection===undefined)continue;
  if(!Array.isArray(collection))throw Error('INTEL_CATEGORIES_INVALID');
  for(const item of collection){const raw=typeof item==='string'?item:item&&typeof item==='object'?item.name:undefined;if(typeof raw==='string')categories.add(name(raw));}
 }
 const proxy=[...categories].filter(n=>proxyNames.has(n)),abuse=[...categories].filter(n=>abuseNames.has(n));
 // ASN type, country, PTR and organization names are deliberately not VPN evidence.
 return proxy.length?{blocked:true,error:'VPN_OR_PROXY_NOT_ALLOWED',categories:proxy}:abuse.length?{blocked:true,error:'NETWORK_REPUTATION_BLOCKED',categories:abuse}:{blocked:false,categories:[]};
}
export class RequestGuardCoordinator {
 constructor(ctx,env,{fetcher=fetch,now=Date.now}={}){
  this.ctx=ctx;this.env=env;this.fetcher=fetcher;this.now=now;this.pending=null;
  this.sql=ctx.storage.sql;this.sql.exec('CREATE TABLE IF NOT EXISTS request_guard_state (key TEXT PRIMARY KEY,value TEXT NOT NULL)');
 }
 get(key){const rows=this.sql.exec('SELECT value FROM request_guard_state WHERE key=?',key).toArray();return rows.length?JSON.parse(rows[0].value):undefined;}
 put(key,value){this.sql.exec('INSERT INTO request_guard_state(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',key,JSON.stringify(value));}
 consume(path,method,scope){
  const now=this.now(),minute=Math.floor(now/60000),group=requestClass(path,method),limits={read:600,write:120,auth:60};
  return this.ctx.storage.transactionSync(()=>{
   const key=scope?'player-rates:'+scope:'rates';
   const rates=this.get(key)||{minute,all:0,read:0,write:0,auth:0};
   if(rates.minute!==minute)Object.assign(rates,{minute,all:0,read:0,write:0,auth:0});
   if(scope){const shared=this.get('shared-player-rates')||{minute,count:0};if(shared.minute!==minute)Object.assign(shared,{minute,count:0});shared.count++;this.put('shared-player-rates',shared);if(shared.count>SHARED_PLAYER_BUDGET)return{status:429,error:'REQUEST_RATE_LIMIT',retryAfter:60};}
   rates.all++;rates[group]++;this.put(key,rates);
   return rates.all<=720&&rates[group]<=limits[group]?null:{status:429,error:'REQUEST_RATE_LIMIT',retryAfter:Math.max(1,Math.ceil(((minute+1)*60000-now)/1000))};
  });
 }
 reservePlayerProbe(){
  const minute=Math.floor(this.now()/60000);
  return this.ctx.storage.transactionSync(()=>{const rate=this.get('player-probes')||{minute,count:0};if(rate.minute!==minute)Object.assign(rate,{minute,count:0});if(rate.count>=IDENTITY_PROBE_BUDGET)return false;rate.count++;this.put('player-probes',rate);return true;});
 }
 async lookup(ip){
  if(this.pending)return this.pending;
  const work=(async()=>{
   const {CF_INTEL_ACCOUNT_ID:account,CF_INTEL_TOKEN:token}=this.env;
   if(typeof account!=='string'||!/^[a-f0-9]{32}$/.test(account)||typeof token!=='string'||token.length<20)throw Error('INTEL_CONFIGURATION_REQUIRED');
   const url=new URL('https://api.cloudflare.com/client/v4/accounts/'+account+'/intel/ip');url.searchParams.set(ip.includes(':')?'ipv6':'ipv4',ip);
   const fetcher=this.fetcher;
   const response=await fetcher(url,{method:'GET',headers:{Authorization:'Bearer '+token,Accept:'application/json','User-Agent':'Superwin-Request-Security/1'},redirect:'manual',signal:AbortSignal.timeout(1500)});
   if(!response.ok||response.status>=300)throw Error('INTEL_UNAVAILABLE');
   const verdict=classifyIntel(await response.json(),ip),checkedAt=this.now(),ttl=verdict.blocked?3600000:600000;
   const cached={...verdict,checkedAt,expiresAt:checkedAt+ttl};this.put('reputation',cached);return cached;
  })();
  this.pending=work;
  try{const verdict=await work;this.put('lookup_after',0);return verdict;}
  catch(error){this.put('lookup_after',this.now()+30000);console.warn(JSON.stringify({event:'network_intel_temporarily_unavailable',retrySeconds:30}));throw error;}
  finally{if(this.pending===work)this.pending=null;}
 }
 async check({ip,path,method,scope}={}){
  if(!normalizeIp(ip)||normalizeIp(ip)!==ip||typeof path!=='string'||!path.startsWith('/')||typeof method!=='string'||!httpMethods.has(method)||scope!==undefined&&!/^[a-f0-9]{64}$/.test(scope)||scope&&requestClass(path,method)==='auth')return{status:503,error:'NETWORK_CHECK_UNAVAILABLE',retryAfter:5};
  const limited=this.consume(path,method,scope);if(limited)return limited;
  return this.reputation(ip,path,method);
 }
 async reputation(ip,path,method){
  const now=this.now(),stored=this.get('reputation');
  const cached=stored&&typeof stored.blocked==='boolean'&&Number.isSafeInteger(stored.checkedAt)&&Number.isSafeInteger(stored.expiresAt)&&stored.checkedAt<=now&&stored.checkedAt<=stored.expiresAt&&stored.expiresAt-stored.checkedAt<=(stored.blocked?3600000:600000)&&(!stored.blocked||['VPN_OR_PROXY_NOT_ALLOWED','NETWORK_REPUTATION_BLOCKED'].includes(stored.error))?stored:null;
  const decision=value=>value?.blocked===true?{status:403,error:value.error}:value?.blocked===false?{status:204}:{status:204,coverage:'unclassified'};
  const retained=cached&&(cached.blocked===true||now-cached.checkedAt<=86400000)?cached:null;
  let verdict=cached;
  if(!verdict||verdict.expiresAt<=now){
   const retry=this.get('lookup_after'),cooling=Number.isSafeInteger(retry)&&retry>now&&retry<=now+30000;
   if(cooling)return decision(retained);
   const refresh=this.lookup(ip).catch(()=>null);
   if(publicDocument(path,method)&&typeof this.ctx.waitUntil==='function'){
    this.ctx.waitUntil(refresh);
    return decision(retained);
   }
   const updated=await refresh;
   // Intel is supplementary network evidence, never account authorization.
   // An outage is unclassified, not VPN evidence or a fabricated clean cache.
   // Positive blocks remain in force until a successful reclassification.
   verdict=updated||retained;
  }
  return decision(verdict);
 }
}
