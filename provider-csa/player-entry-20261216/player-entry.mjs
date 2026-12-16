// Inject only into the Player initialization modules. No cross-page data cache.
function earlyConfig(){
 if(location.pathname!=='/'||location.hostname!=='superwinn.net')return;
 const slot=Symbol.for('superwin.entry.config.v1');
 if(window[slot])return;
 const state=window[slot]={at:Date.now()};
 const controller=new AbortController();
 const timer=setTimeout(()=>controller.abort(),10000);
 state.pending=fetch('/api/config',{credentials:'same-origin',cache:'no-store',headers:{accept:'application/json'},signal:controller.signal})
  .then(async response=>{
   if(!response.ok){const error=new Error('Unable to open Superwin.');error.status=response.status;
    error.after=response.headers.get('retry-after');throw error;}
   const value=await response.json();
   if(value?.portal!=='player'||!Array.isArray(value.games))throw new Error('Invalid player configuration');
   return value;
  }).finally(()=>clearTimeout(timer));
 state.pending.catch(()=>{});
 // The legacy catalogue reads the same public games array on this page.
 // Give it a copy so its normalization cannot mutate React's configuration.
 state.games=new Promise((resolve,reject)=>{
  state.ready=value=>resolve(new Response(JSON.stringify({games:value.games,provider_games:value.provider_games})));
  state.failed=reject;
  state.pending.then(state.ready,()=>{}).catch(reject);
 });
 state.games.catch(()=>{});
 setTimeout(()=>{state.failed(new Error('Game list unavailable'));delete state.pending;delete state.games;delete state.ready;delete state.failed;},30000);
}

async function swEntryRead(path,read){
 if(path!=='config'&&path!=='me')return read();
 const slot=Symbol.for('superwin.entry.config.v1');
 let pending;
 if(path==='config'){
  const state=window[slot]||(window[slot]={});
  if(Date.now()-state.at<30000)pending=state.pending;
  delete state.pending;
 }
 for(let attempt=0;;attempt++){
  try{
   const data=await (attempt===0&&pending?pending:read());
   if(path==='config'&&(!data||data.portal!=='player'||!Array.isArray(data.games)))throw new Error('Unable to open Superwin.');
   if(path==='config')window[slot]?.ready?.(data);
   return data;
  }catch(error){
   const code=error.status||0;
   if(attempt>=(path==='me'?1:2)||code>=400&&code<500&&![408,429].includes(code)){if(path==='config')window[slot]?.failed?.(error);throw error;}
   const after=error.after;
   const delay=after?(Number.isFinite(Number(after))?Number(after)*1000:Date.parse(after)-Date.now()):0;
   if(delay>30000){if(path==='config')window[slot]?.failed?.(error);throw error;}
   const ms=Math.max(delay||0,code===429?2000:attempt===0?240:950)+Math.random()*160;
   await new Promise(resolve=>{
    const resume=()=>{clearTimeout(timer);window.removeEventListener('online',resume);resolve();};
    const timer=setTimeout(resume,navigator.onLine===false?Math.max(ms,12000):ms);
    if(navigator.onLine===false)window.addEventListener('online',resume,{once:true});
   });
  }
 }
}

export const oldLobbyPath='/native-library/expansion/r1/lobby.mjs';
export const appPath='/zplay-player-20261119-play-now-r1/player-app.mjs';
export const lobbyPath='/csa-assets-r3/catalogue-first-page.mjs';
export function patch(path,source){
 if(source.includes('/*sw-entry-v1*/'))return source;
 const start='/*sw-entry-v1*/\n;('+earlyConfig.toString()+')();\n';
 if(path===lobbyPath&&source.includes('export const firstPageResponse'))return start+source;
 const extra="fetch('/api/config',{credentials:'same-origin',cache:'no-store',headers:{accept:'application/json'}})";
 if(path===oldLobbyPath&&source.split(extra).length===2){
  return start+source.replace(extra,"(window[Symbol.for('superwin.entry.config.v1')]?.games||"+extra+")");
 }
 const config='ye(""),ce("config").then(';
 const me='read:()=>ce("me"),update:r';
 if(path!==appPath||source.split(config).length!==2||source.split(me).length!==2)return source;
 return start+swEntryRead.toString()+'\n'+source
  .replace(config,'ye(""),swEntryRead("config",()=>ce("config")).then(')
  .replace(me,'read:()=>swEntryRead("me",()=>ce("me")),update:r');
}
export default {async fetch(request,env){
 const u=new URL(request.url);
 if(request.method!=='GET'||u.hostname!=='superwinn.net'||![appPath,lobbyPath,oldLobbyPath].includes(u.pathname)||request.headers.has('range'))return env.PLAYER.fetch(request);
 const res=await env.PLAYER.fetch(request);
 if(res.status!==200||!/(?:java|ecma)script/i.test(res.headers.get('content-type')||''))return res;
 const raw=await res.text();
 const body=patch(u.pathname,raw),headers=new Headers(res.headers);
 for(const key of ['content-length','content-encoding','etag','last-modified','content-md5','digest'])headers.delete(key);
 headers.set('cache-control','private, no-store');
 if(body!==raw)headers.set('x-sw-entry','v2');
 return new Response(body,{headers});
}};
