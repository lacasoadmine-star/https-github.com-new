export const CANONICAL = 'https://superwinn.net';
export const ALIASES = new Set(['nextwin.superwinn.net','play.superwinn.net','www.superwinn.net','superwin-player.apdiy61.workers.dev']);
const PREFIX = '/_player/session-transfer/';
const nonceName = challenge => '__Host-superwin_transfer_'+challenge;
const AUTH_COOKIES = new Set(['sw_session','__Host-zplay_presence']);
const bytes = new TextEncoder();
const random = () => Array.from(crypto.getRandomValues(new Uint8Array(32)), b=>b.toString(16).padStart(2,'0')).join('');
export const hash = async value => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes.encode(value))),b=>b.toString(16).padStart(2,'0')).join('');
const escape = value => String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const privateHeaders = () => new Headers({'cache-control':'private, no-store','referrer-policy':'no-referrer','x-content-type-options':'nosniff','x-superwin-canonical':'20261208-r1','vary':'Cookie'});
function redirect(url,status=303) { const headers=privateHeaders();headers.set('location',url);return new Response(null,{status,headers}); }
function errorPage(status=503) {
  const headers=privateHeaders();headers.set('content-type','text/html; charset=utf-8');headers.set('content-security-policy',"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'");
  return new Response('<!doctype html><html lang="en"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Superwin</title><h1>Superwin</h1><p>Your existing account remains unchanged. Continue on the main Player website.</p><a href="https://superwinn.net/">Open Superwin</a></html>',{status,headers});
}
export function cleanPath(input) {
  if (typeof input !== 'string' || !input.startsWith('/') || input.startsWith('//') || /[\\\r\n]/.test(input)) return '/';
  let url;try{url=new URL(input,CANONICAL);}catch{return '/';}
  if(url.origin!==CANONICAL || url.pathname.startsWith(PREFIX))return '/';
  let decoded;try{decoded=decodeURIComponent(url.pathname);}catch{return '/';}
  if(decoded.startsWith('//')||/[\\\x00-\x1f]/.test(decoded))return '/';
  if(['/en','/en/'].includes(url.pathname))url.pathname='/';
  if(url.pathname==='/'){
    if(url.searchParams.get('view')==='games')url.searchParams.delete('view');
    url.searchParams.delete('signed_out');
  }
  return url.pathname+url.search;
}
function cookieMap(header) {
  const result=new Map();
  for(const part of (header||'').split(';')){
    const index=part.indexOf('=');if(index<1)continue;
    const name=part.slice(0,index).trim(),value=part.slice(index+1).trim();
    if(value && !/[\r\n]/.test(value))result.set(name,value);
  }
  return result;
}
function pairs(request) {return [...cookieMap(request.headers.get('cookie'))].filter(([name])=>AUTH_COOKIES.has(name)).map(([name,value])=>name+'='+value).join('; ');}
function setCookies(response, incoming) {
  const values=new Map([...cookieMap(incoming)].filter(([name])=>AUTH_COOKIES.has(name)).map(([name,value])=>[name,name+'='+value+'; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age='+(name==='sw_session'?34560000:3600)]));
  for(const cookie of response.headers.getSetCookie?.()||[]){
    const name=cookie.slice(0,cookie.indexOf('='));if(!AUTH_COOKIES.has(name))continue;
    const normalized=cookie.split(';').filter((part,i)=>i===0||!/^\s*(?:domain|path|secure|httponly|samesite)(?:\s*=|\s*$)/i.test(part)).join(';')+'; Path=/; Secure; HttpOnly; SameSite=Lax';
    values.set(name,normalized);
  }
  return [...values.values()];
}
async function identity(request,env,cookieHeader=pairs(request)) {
  if(!/(?:^|;\s*)sw_session=[a-f0-9]{64}(?:;|$)/i.test(cookieHeader))return null;
  const headers=new Headers(request.headers);
  for(const name of ['content-length','content-type','content-encoding','x-guard-content-length','origin','referer'])headers.delete(name);
  headers.set('cookie',cookieHeader);headers.set('accept','application/json');
  const response=await env.PLAYER.fetch(new Request(CANONICAL+'/api/me',{headers}));
  if(!response.ok)return null;
  const profile=await response.json().catch(()=>null),user=profile?.user||profile;
  if(!user?.id || user.role!=='player' || user.status&&user.status!=='active')return null;
  return {id:String(user.id),cookies:setCookies(response,cookieHeader)};
}
const from64 = value => Uint8Array.from(atob(value),c=>c.charCodeAt(0));
const to64 = value => btoa(String.fromCharCode(...value));
async function encryptionKey(env) {
  if(typeof env.HANDOFF_ENCRYPTION_KEY!=='string')throw Error('HANDOFF_NOT_CONFIGURED');
  const value=from64(env.HANDOFF_ENCRYPTION_KEY);if(value.length!==32)throw Error('HANDOFF_NOT_CONFIGURED');
  return crypto.subtle.importKey('raw',value,'AES-GCM',false,['encrypt','decrypt']);
}
const aad = (challenge,context) => bytes.encode(JSON.stringify(['superwin-player-transfer-v1',challenge,context.source,context.path,context.kind]));
export async function seal(env,challenge,context,value) {
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const data=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad(challenge,context)},await encryptionKey(env),bytes.encode(JSON.stringify(value)));
  return {iv:to64(iv),data:to64(new Uint8Array(data))};
}
export async function unseal(env,challenge,context,box) {
  const data=await crypto.subtle.decrypt({name:'AES-GCM',iv:from64(box.iv),additionalData:aad(challenge,context)},await encryptionKey(env),from64(box.data));
  return JSON.parse(new TextDecoder().decode(data));
}
function object(env,challenge) {return env.HANDOFFS.getByName(challenge);}
function continuePlay(path,cookies=[]) {
  const nonce=random(),headers=privateHeaders();headers.set('content-type','text/html; charset=utf-8');
  headers.set('content-security-policy',"default-src 'none'; script-src 'nonce-"+nonce+"'; form-action "+CANONICAL+"; frame-ancestors 'none'; base-uri 'none'");
  for(const cookie of cookies)headers.append('set-cookie',cookie);
  const html='<!doctype html><html lang="en"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Superwin</title><form id="continue" method="post" action="'+CANONICAL+escape(path)+'"><input type="hidden" name="mode" value="real"><noscript><button>Play</button></noscript></form><script nonce="'+nonce+'">document.getElementById("continue").requestSubmit();</script></html>';
  return new Response(html,{headers});
}
function startPlay(source,path) {
  const nonce=random(),headers=privateHeaders();headers.set('content-type','text/html; charset=utf-8');
  headers.set('content-security-policy',"default-src 'none'; script-src 'nonce-"+nonce+"'; form-action "+CANONICAL+"; frame-ancestors 'none'; base-uri 'none'");
  return new Response('<!doctype html><html lang="en"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Superwin</title><form id="continue" method="post" action="'+CANONICAL+PREFIX+'start"><input type="hidden" name="from" value="'+escape(source)+'"><input type="hidden" name="path" value="'+escape(path)+'"><noscript><button>Continue to Superwin</button></noscript></form><script nonce="'+nonce+'">document.getElementById("continue").requestSubmit();</script></html>',{headers});
}
function normalNavigation(request,url) {
  if(url.pathname.startsWith('/api/')||url.pathname==='/_player/presence')return false;
  if(!['GET','HEAD'].includes(request.method))return false;
  if(/prefetch|prerender/i.test((request.headers.get('purpose')||'')+' '+(request.headers.get('sec-purpose')||'')))return false;
  return url.pathname==='/' || /^\/games\//.test(url.pathname) || ['/en','/en/','/robots.txt','/sitemap.xml','/site.webmanifest'].includes(url.pathname) || request.headers.get('sec-fetch-dest')==='document' || /text\/html/i.test(request.headers.get('accept')||'');
}
async function transfer(request,env,url) {
  const step=url.pathname.slice(PREFIX.length);
  if(step==='health'&&request.method==='GET'&&url.origin===CANONICAL){
    try{await encryptionKey(env);return Response.json({service:'superwin-player-canonical',canonical:CANONICAL+'/',ready:typeof env.HANDOFFS?.getByName==='function'&&typeof env.PLAYER?.fetch==='function'},{headers:privateHeaders()});}catch{return Response.json({service:'superwin-player-canonical',canonical:CANONICAL+'/',ready:false},{status:503,headers:privateHeaders()});}
  }
  if(step==='start' && url.origin===CANONICAL){
    if(!['GET','POST'].includes(request.method))return errorPage(405);
    let source,path,kind='browse';
    if(request.method==='POST'){
      const origin=request.headers.get('origin')||'';let host;try{host=new URL(origin).hostname;}catch{return errorPage(403);}
      if(!ALIASES.has(host)||origin!=='https://'+host||!/^application\/x-www-form-urlencoded(?:;|$)/i.test(request.headers.get('content-type')||''))return errorPage(403);
      const raw=await request.text();if(raw.length>4096)return errorPage(413);
      const form=new URLSearchParams(raw);source=form.get('from');path=cleanPath(form.get('path'));
      if(source!==host||!/^\/games\/csa_[a-z0-9_-]{1,64}$/.test(path))return errorPage(400);
      kind='play';
    }else{
      source=url.searchParams.get('from');path=cleanPath(url.searchParams.get('path')||'/');
      if(!ALIASES.has(source))return errorPage(400);
      if(await identity(request,env))return redirect(CANONICAL+path);
    }
    const secret=random(),challenge=await hash(secret),context={source,path,kind};
    if(!await object(env,challenge).begin(context))return errorPage();
    const result=redirect('https://'+source+PREFIX+'issue?challenge='+challenge);
    result.headers.append('set-cookie',nonceName(challenge)+'='+secret+'; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=120');
    return result;
  }
  if(!['GET'].includes(request.method))return errorPage(405);
  const challenge=url.searchParams.get('challenge')||'';
  if(!/^[a-f0-9]{64}$/.test(challenge))return errorPage(400);
  if(step==='issue'&&ALIASES.has(url.hostname)){
    const stub=object(env,challenge),context=await stub.context();
    if(!context||context.source!==url.hostname||context.phase!=='waiting')return errorPage(410);
    const player=await identity(request,env);
    if(!player)return redirect(CANONICAL+context.path);
    if(!await stub.attach(await seal(env,challenge,context,player)))return errorPage(410);
    return redirect(CANONICAL+PREFIX+'finish?challenge='+challenge);
  }
  if(step==='finish'&&url.origin===CANONICAL){
    const secret=cookieMap(request.headers.get('cookie')).get(nonceName(challenge))||'';
    if(!/^[a-f0-9]{64}$/.test(secret)||await hash(secret)!==challenge)return errorPage(403);
    const record=await object(env,challenge).take();if(!record)return errorPage(410);
    const offered=await unseal(env,challenge,record,record.box);
    const cookieHeader=offered.cookies.map(value=>value.split(';')[0]).join('; ');
    const player=await identity(request,env,cookieHeader);if(!player||player.id!==offered.id)return errorPage(401);
    const existing=await identity(request,env);
    if(existing&&existing.id!==player.id)return errorPage(409);
    const cookies=[...(existing?.cookies||player.cookies),nonceName(challenge)+'=; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=0'];
    if(record.kind==='play')return continuePlay(record.path,cookies);
    const result=redirect(CANONICAL+record.path);for(const cookie of cookies)result.headers.append('set-cookie',cookie);return result;
  }
  return errorPage(404);
}
export default {
  async fetch(request,env,ctx) {
    const url=new URL(request.url);
    if(url.hostname!=='superwinn.net'&&!ALIASES.has(url.hostname))return new Response('Not found',{status:404});
    if(url.protocol!=='https:'||(url.hostname==='superwinn.net'&&url.origin!==CANONICAL))return ['GET','HEAD'].includes(request.method)?redirect(CANONICAL+cleanPath(url.pathname+url.search),308):errorPage(400);
    if(url.pathname.startsWith(PREFIX)){
      try{return await transfer(request,env,url);}catch{return errorPage();}
    }
    if(ALIASES.has(url.hostname)&&request.method==='POST'&&/^\/games\/csa_[a-z0-9_-]{1,64}$/.test(url.pathname)){
      if(request.headers.get('origin')!==url.origin||!/^application\/x-www-form-urlencoded(?:;|$)/i.test(request.headers.get('content-type')||''))return errorPage(403);
      if(await request.text()!=='mode=real')return errorPage(400);
      if(!pairs(request))return redirect(CANONICAL+'/?auth=login&return_to='+encodeURIComponent(url.pathname));
      return startPlay(url.hostname,url.pathname);
    }
    if(normalNavigation(request,url)){
      const path=cleanPath(url.pathname+url.search);
      if(ALIASES.has(url.hostname)){
        const session=/(?:^|;\s*)sw_session=[a-f0-9]{64}(?:;|$)/i.test(pairs(request));
        if(session&&request.method==='GET')return redirect(CANONICAL+PREFIX+'start?from='+url.hostname+'&path='+encodeURIComponent(path));
        return redirect(CANONICAL+path,308);
      }
      if(path!==url.pathname+url.search)return redirect(CANONICAL+path,308);
    }
    const response=await env.PLAYER.fetch(request);
    if(/^\/games\/csa_[a-z0-9_-]+$/.test(url.pathname)&&response.headers.get('content-type')?.includes('text/html')){
      const source=await response.text(),headers=new Headers(response.headers);
      for(const name of ['content-length','content-encoding','etag','last-modified'])headers.delete(name);
      return new Response(source.replace(/<title\b[^>]*>[\s\S]*?<\/title>/i,'<title>Superwin</title>'),{status:response.status,statusText:response.statusText,headers});
    }
    return response;
  }
};
