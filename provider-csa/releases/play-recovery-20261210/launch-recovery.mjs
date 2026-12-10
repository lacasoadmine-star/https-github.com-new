// Recover only the application's actual failed game document. No launch,
// wallet, provider response, successful iframe, or expired-grant rule is changed.
const noticeName='__Host-sw_play_launch_notice';
const scriptPath='/csa-assets-r3/play-launch-notice-v1.mjs';
const cookieOptions='; Path=/; Secure; HttpOnly; SameSite=Lax';
const clearNotice=noticeName+'=; Max-Age=0'+cookieOptions;
const encoder=new TextEncoder();
const token=request=>request.headers.get('cookie')?.match(/(?:^|;\s*)sw_session=([a-f0-9]{64})(?:;|$)/)?.[1]||'';
const safeStatus=status=>[402,404,409,410,422,429,500,502,503,504].includes(status);
async function key(env){const secret=env.REQUEST_GUARD_SECRET||env.CSA_SECRET;return typeof secret==='string'&&secret.length>=16?crypto.subtle.importKey('raw',encoder.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']):null;}
const proof=(request,expires,status,login)=>encoder.encode('superwin-launch-notice-v1\n'+new URL(request.url).origin+'\n'+expires+'\n'+status+'\n'+login);
export async function createLaunchNotice(request,env,status,now=Date.now()){
 const login=token(request),secret=await key(env);if(!login||!secret||!safeStatus(status))return null;
 const expires=Math.floor(now/1000)+60,signature=new Uint8Array(await crypto.subtle.sign('HMAC',secret,proof(request,expires,status,login)));
 const hex=[...signature].map(n=>n.toString(16).padStart(2,'0')).join('');
 return noticeName+'=v1.'+expires+'.'+status+'.'+hex+'; Max-Age=60'+cookieOptions;
}
export async function validLaunchNotice(request,env,now=Date.now()){
 const login=token(request),value=request.headers.get('cookie')?.match(/(?:^|;\s*)__Host-sw_play_launch_notice=([^;]{1,160})(?:;|$)/)?.[1],match=/^v1\.(\d{10})\.(\d{3})\.([a-f0-9]{64})$/.exec(value||'');
 if(!login||!match||!safeStatus(Number(match[2])))return false;
 const remaining=Number(match[1])-Math.floor(now/1000);if(remaining<=0||remaining>60)return false;
 const secret=await key(env);if(!secret)return false;
 const signature=Uint8Array.from(match[3].match(/../g),pair=>parseInt(pair,16));
 return crypto.subtle.verify('HMAC',secret,signature,proof(request,match[1],match[2],login));
}
export function installLaunchNotice(){
 if(!document.querySelector('script[data-sw-launch-notice="1"]')||window.__swLaunchNotice)return;
 window.__swLaunchNotice=true;
 const mount=()=>{
  const main=document.querySelector('.player-main');if(!main)return false;
  const note=document.createElement('section');note.setAttribute('role','status');note.dataset.swLaunchNotice='1';
  note.style.cssText='display:flex;align-items:center;gap:12px;margin:12px 0;padding:12px 16px;border:1px solid #36536b;border-radius:8px;background:#102233;color:#f1f6fb;font:400 16px/1.5 system-ui,sans-serif;overflow-wrap:anywhere;box-sizing:border-box;max-width:100%';
  const message=document.createElement('span');message.textContent='The game could not open. You can choose another game or try again.';message.style.cssText='flex:1;min-width:0';
  const close=document.createElement('button');close.type='button';close.textContent='Dismiss';close.setAttribute('aria-label','Dismiss game message');close.style.cssText='flex:0 0 auto;min-height:44px;max-width:100%;border:1px solid #577286;border-radius:6px;padding:8px;color:inherit;background:transparent;font:inherit;cursor:pointer';close.addEventListener('click',()=>note.remove());
  note.append(message,close);main.prepend(note);return true;
 };
 if(mount())return;
 const observer=new MutationObserver(()=>{if(mount()){observer.disconnect();clearTimeout(timer);}});
 observer.observe(document.body,{childList:true,subtree:true});const timer=setTimeout(()=>observer.disconnect(),10000);
 window.addEventListener('pagehide',()=>{observer.disconnect();clearTimeout(timer);},{once:true});
}
const client='('+installLaunchNotice.toString()+')();\n';
const htmlNavigation=request=>{
 const mode=request.headers.get('sec-fetch-mode'),destination=request.headers.get('sec-fetch-dest');
 // The retained Player service can rewrite mode to cors while preserving HTML
 // navigation intent. Explicit frames/XHR destinations must never get a lobby.
 if(destination&&destination!=='document'||request.headers.get('x-requested-with')==='XMLHttpRequest')return false;
 if(destination==='document')return true;
 if(mode&&mode!=='navigate')return false;
 return mode==='navigate'||destination==='document'||/(?:^|,)\s*text\/html(?:\s*[;,]|$)/i.test(request.headers.get('accept')||'');
};
function responseHeaders(response){const headers=new Headers(response.headers);for(const name of ['content-length','content-encoding','etag','last-modified'])headers.delete(name);headers.set('cache-control','private, no-store');return headers;}
export function installLaunchRecovery(retained,{now=Date.now,log=record=>console.warn(record)}={}){
 return {...retained,async fetch(request,env,ctx){
  const url=new URL(request.url),path=url.pathname;
  if(env.PORTAL==='player'&&path===scriptPath&&['GET','HEAD'].includes(request.method))return new Response(request.method==='HEAD'?null:client,{headers:{'content-type':'application/javascript; charset=utf-8','cache-control':'public, max-age=86400','x-content-type-options':'nosniff'}});
  const response=await retained.fetch(request,env,ctx);
  if(env.PORTAL!=='player'||!['GET','POST'].includes(request.method)||!htmlNavigation(request)||/prefetch|prerender/i.test((request.headers.get('purpose')||'')+' '+(request.headers.get('sec-purpose')||''))||!/^text\/html(?:;|$)/i.test(response.headers.get('content-type')||''))return response;
  if(/^\/games\/csa_[a-z0-9_-]{1,64}\/?$/.test(path)&&safeStatus(response.status)){
   // Invalid origin and invalid form requests retain their original403/400.
   if(request.method==='POST'&&(request.headers.get('origin')!==url.origin||!/^application\/x-www-form-urlencoded(?:\s*;|$)/i.test(request.headers.get('content-type')||'')))return response;
   const body=await response.clone().text();
   if(!body.includes('<h1>Game unavailable</h1>'))return response;
   const headers=responseHeaders(response);headers.delete('content-type');headers.set('location',url.origin+'/?view=games');headers.set('referrer-policy','same-origin');
   const notice=await createLaunchNotice(request,env,response.status,now());if(notice)headers.append('set-cookie',notice);
   try{log({event:'csa_failed_game_document_recovered',route:request.method==='POST'?'game-post':'game-get',status:response.status,providerRetry:false});}catch{}
   return new Response(null,{status:303,headers});
  }
  if(request.method==='GET'&&path==='/'&&response.status===200&&await validLaunchNotice(request,env,now())){
   const body=await response.text(),headers=responseHeaders(response);headers.append('set-cookie',clearNotice);
   if(!body.includes('</head>'))return new Response(body,{status:response.status,headers});
   return new Response(body.replace('</head>','<script type="module" data-sw-launch-notice="1" src="'+scriptPath+'"></script></head>'),{status:response.status,headers});
  }
  return response;
 }};
}
