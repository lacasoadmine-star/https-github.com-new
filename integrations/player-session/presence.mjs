// A server-signed, session-bound sixty-minute presence lease. Never replaces
// the platform's existing authentication or wallet authorization.
export const TTL=60*60*1000,LEASE='__Host-zplay_presence';
const utf8=new TextEncoder(),keys=new Map();
const bytes=s=>Uint8Array.from(atob(s.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0));
const base64=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
async function key(secret){if(typeof secret!=='string'||secret.length<32)throw Error('PRESENCE_KEY_NOT_CONFIGURED');if(!keys.has(secret))keys.set(secret,crypto.subtle.importKey('raw',utf8.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']));return keys.get(secret);}
export function cookies(request){const raw=request.headers.get('cookie')||'';return {session:raw.match(/(?:^|;\s*)sw_session=([a-f0-9]{64})(?:;|$)/)?.[1]||'',lease:raw.match(/(?:^|;\s*)__Host-zplay_presence=([^;]+)(?:;|$)/)?.[1]||''};}
async function identity(token){return base64(await crypto.subtle.digest('SHA-256',utf8.encode(token)));}
export async function issue(token,secret,now=Date.now()){
 const payload=base64(utf8.encode(JSON.stringify({v:1,s:await identity(token),exp:now+TTL})));
 return payload+'.'+base64(await crypto.subtle.sign('HMAC',await key(secret),utf8.encode(payload)));
}
async function signedExpiry(value,token,secret){
 try{const [payload,signature,...rest]=value.split('.');if(rest.length||!payload||!signature)return null;
 if(!await crypto.subtle.verify('HMAC',await key(secret),bytes(signature),utf8.encode(payload)))return null;
 const d=JSON.parse(new TextDecoder().decode(bytes(payload)));
 return d.v===1&&d.s===await identity(token)&&Number.isSafeInteger(d.exp)?d.exp:null;
 }catch{return null;}
}
export async function verify(value,token,secret,now=Date.now()){
 const expiry=await signedExpiry(value,token,secret);
 return expiry!==null&&expiry>now&&expiry<=now+TTL;
}
function cookie(value,seconds=TTL/1000){return LEASE+'='+value+'; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age='+seconds;}
export function expire(response){const r=new Response(response.body,response);r.headers.append('Set-Cookie',cookie('',0));r.headers.append('Set-Cookie','sw_session=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0');r.headers.set('Cache-Control','no-store');r.headers.set('X-Zplay-Session','expired');return r;}
const reply=(body,status)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
export function publicAPI(path){return ['/api/config','/api/health','/api/session','/api/slots/session','/api/slots/games','/api/player-game-catalog','/api/internal-catalog'].includes(path)||/^\/api\/slots\/games\/[a-z0-9_]+$/.test(path);}
export function withoutSession(request){const headers=new Headers(request.headers);headers.delete('cookie');headers.delete('authorization');return new Request(request,{headers});}
// The original Player router calls decorateSession with this exact request
// after its own machine/API checks. Never forward an action from this gate.
const renewAfterAuthorization=new WeakSet();
async function renewed(response,token,env,now){
 if(!response.ok||response.headers.has('set-cookie')||response.headers.get('X-Zplay-Session')==='expired')return response;
 const r=new Response(response.body,response);
 r.headers.append('Set-Cookie',cookie(await issue(token,env.PLAYER_PRESENCE_KEY,now)));
 r.headers.set('Cache-Control','private, no-store');
 return r;
}
async function checkNativePlayer(request,previous,env,ctx,token){
 const headers=new Headers(request.headers);
 for(const name of ['authorization','content-type','content-length','content-encoding','x-guard-content-length','if-modified-since','if-none-match','range'])headers.delete(name);
 headers.set('cookie','sw_session='+token);
 headers.set('accept','application/json');
 headers.set('cache-control','no-store');
 try{
  const response=await previous.fetch(new Request(new URL('/api/me',request.url),{headers,redirect:'manual'}),env,ctx);
  if(response.status===401)return {active:false};
  if(!response.ok)return null;
  const identity=await response.clone().json();
  if(identity?.authenticated===false)return {active:false};
  const user=identity?.user??identity;
  if(!user?.id||typeof user.role!=='string')return null;
  return {active:user.role==='player'&&(!user.status||user.status==='active'),response};
 }catch{return null;}
}
export async function sessionGate(request,env,previous,ctx,{now=Date.now()}={}){
 const url=new URL(request.url),path=url.pathname,c=cookies(request),presence=path==='/_player/presence';
 if(presence){
  if(request.method!=='POST')return reply({detail:'METHOD_NOT_ALLOWED'},405);
  if(request.headers.get('origin')!==url.origin)return reply({detail:'INVALID_ORIGIN'},403);
 }
 if(!presence&&!path.startsWith('/api/'))return null;
 if(!presence&&request.method==='POST'&&/^\/api\/(?:(?:auth|player)\/)?(?:login|register|logout)$/.test(path))return null;
 if(!c.session)return presence?reply({active:false},401):null;
 if((request.headers.get('cookie')||'').split(';').filter(x=>x.trim().startsWith('sw_session=')).length!==1)
  return reply({detail:'PLAYER_SESSION_AMBIGUOUS'},401);
 const expiry=c.lease?await signedExpiry(c.lease,c.session,env.PLAYER_PRESENCE_KEY):null;
 const valid=expiry!==null&&expiry>now&&expiry<=now+TTL;
 let checked=null;
 // The presence cookie expires during studio navigation or a closed tab.
 // Only the native Player identity can renew it for the same login token.
 if(!valid&&(!c.lease||expiry!==null&&expiry<=now)){
  if(!['GET','HEAD'].includes(request.method)&&request.headers.get('origin')!==url.origin)return reply({detail:'INVALID_ORIGIN'},403);
  checked=await checkNativePlayer(request,previous,env,ctx,c.session);
  if(!checked){
   if(['GET','HEAD'].includes(request.method)&&publicAPI(path))return previous.fetch(withoutSession(request),env,ctx);
   return reply({detail:'PLAYER_SESSION_UNAVAILABLE'},503);
  }
 }
 if(!valid&&!checked?.active){
  if(presence)return expire(reply({active:false,detail:'PLAYER_SESSION_EXPIRED'},401));
  if(['GET','HEAD'].includes(request.method)&&publicAPI(path))return expire(await previous.fetch(withoutSession(request),env,ctx));
  return expire(reply({detail:'PLAYER_SESSION_EXPIRED'},401));
 }
 if(presence){const r=reply({active:true,expiresAt:now+TTL},200);r.headers.append('Set-Cookie',cookie(await issue(c.session,env.PLAYER_PRESENCE_KEY,now)));return r;}
 if(checked){
  if(path==='/api/me'&&request.method==='GET')return renewed(checked.response,c.session,env,now);
  renewAfterAuthorization.add(request);
 }
 return null;
}
export async function decorateSession(request,response,env,{now=Date.now()}={}){
 const path=new URL(request.url).pathname,c=cookies(request);
 const set=response.headers.get('Set-Cookie')||'',fresh=set.match(/(?:^|,\s*)sw_session=([a-f0-9]{64})(?:;|$)/)?.[1];
 const login=request.method==='POST'&&response.ok&&fresh;
 const clear=request.method==='POST'&&/\/(?:auth\/)?logout$/.test(path);
 if(clear)return expire(response);
 if(login){const r=new Response(response.body,response);r.headers.append('Set-Cookie',cookie(await issue(fresh,env.PLAYER_PRESENCE_KEY,now)));r.headers.set('Cache-Control','no-store');r.headers.set('X-Zplay-Session','started');return r;}
 // A game grant or a separate upstream service can refuse a request while
 // the canonical login remains valid. Only canonical identity endpoints may
 // end the login here; every other handler still enforces its own auth.
 if(response.status===401&&c.session&&path==='/api/me')return expire(response);
 if(renewAfterAuthorization.delete(request))return renewed(response,c.session,env,now);
 return response;
}
