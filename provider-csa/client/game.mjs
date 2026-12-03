const $=id=>document.getElementById(id),status=$('status'),retry=$('retry'),signin=$('signin');
const match=/^\/games\/csa_([a-z0-9_-]{1,64})\/?$/.exec(location.pathname),RETRY_MS=[750,2000,5000];
const temporary=new Set(['NETWORK_ERROR','WALLET_CONNECTION_PENDING','WALLET_BACKEND_PENDING','CSA_WALLET_UNAVAILABLE','PROVIDER_CONNECTION_UNAVAILABLE','PROVIDER_UNAVAILABLE','PLAYER_SESSION_UNAVAILABLE','PLAYER_PROFILE_UNAVAILABLE']);
let busy=false,disposed=false,active=false,retryTimer=null,retryAttempt=0,controller=null;
const failure=code=>Object.assign(Error(code||'NETWORK_ERROR'),{code:code||'NETWORK_ERROR'});
function state(value,code=''){
 document.body.dataset.state=value;status.dataset.errorCode=code;retry.hidden=value!=='idle';signin.hidden=value!=='login';
 status.textContent=value==='loading'?'Loading game':value==='login'?'Sign in to play':value==='idle'?'Play connection paused':'';
}
function stopRetry(){if(retryTimer!==null)clearTimeout(retryTimer);retryTimer=null;}
function nativeUrl(source){let url;try{url=new URL(source);}catch{throw failure('GAME_CONNECTION_UNAVAILABLE');}if(url.protocol!=='https:'||url.username||url.password||url.hostname!=='api.casinosoftwareaggregator.com'&&url.origin!==location.origin)throw failure('GAME_CONNECTION_UNAVAILABLE');return url;}
function embed(game){
 const url=nativeUrl(game.launch_url),name=typeof game.game_name==='string'?game.game_name.trim():'';
 if(name){$('title').textContent=name;document.title=name+' · Nextwin';}
 const frame=document.createElement('iframe');frame.id='native-game';frame.title=name||'Game';frame.allow='autoplay; fullscreen';frame.allowFullscreen=true;frame.referrerPolicy='strict-origin-when-cross-origin';
 // Display the provider immediately. A slow frame load must never be hidden
 // by a dashboard spinner or trigger a duplicate financial session.
 frame.src=url.href;$('native-game')?.remove();document.querySelector('main').prepend(frame);active=true;stopRetry();state('native');
}
function autoRetry(code){if(!temporary.has(code)||retryAttempt>=RETRY_MS.length||document.visibilityState==='hidden'||navigator.onLine===false)return false;stopRetry();retryTimer=setTimeout(()=>{retryTimer=null;void open(false);},RETRY_MS[retryAttempt++]);return true;}
async function open(manual=true){
 if(busy||disposed||active||!match)return;if(manual)retryAttempt=0;stopRetry();busy=true;retry.disabled=true;controller=new AbortController();const timeout=setTimeout(()=>controller?.abort(),25000);state('loading');
 try{
  // Launch already authenticates the original cookie and canonical wallet on
  // the server. A second browser preflight delayed Play and could block a
  // valid launch on an unrelated context read. Never duplicate that gate here.
  const launch=await fetch('/api/csa/launch',{method:'POST',credentials:'same-origin',headers:{'content-type':'application/json'},body:JSON.stringify({game_id:match[1],mode:'real',device:matchMedia('(max-width:700px)').matches?'mobile':'desktop'}),signal:controller.signal}),game=await launch.json().catch(()=>null);if(!launch.ok)throw failure(game?.error);if(game?.currency!=='ETB'||game.demo!==false)throw failure('GAME_CONNECTION_UNAVAILABLE');
  if(disposed)return;
  if(!disposed)embed(game);
 }catch(error){if(!disposed){const code=error.code||'NETWORK_ERROR',login=['PLAYER_LOGIN_REQUIRED','ACTIVE_PLAYER_SESSION_REQUIRED'].includes(code);if(login)state('login',code);else if(autoRetry(code))state('loading',code);else state('idle',code);}}
 finally{clearTimeout(timeout);controller=null;busy=false;retry.disabled=false;}
}
if(match)signin.href='/?return_to='+encodeURIComponent(location.pathname);
retry.addEventListener('click',()=>void open());
window.addEventListener('online',()=>{if(!disposed&&!busy)void open();});
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')stopRetry();else if(!disposed&&!busy&&temporary.has(status.dataset.errorCode))void open();});
window.addEventListener('pagehide',()=>{disposed=true;stopRetry();controller?.abort();});window.addEventListener('pageshow',event=>{if(event.persisted){disposed=false;if(!active)void open();}});
function start(){const initial=document.body.dataset.initialState;if(!match){state('idle','GAME_NOT_FOUND');retry.hidden=true;}else if(document.body.dataset.nativeSession==='1'&&$('native-game')){try{nativeUrl($('native-game').src);active=true;state('native');}catch(error){$('native-game').remove();state('idle',error.code);}}else if(initial==='login'||initial==='idle'){const code=document.body.dataset.initialError||'';state(initial,code);if(initial==='idle'&&autoRetry(code))state('loading',code);}else void open();}
if(document.prerendering)document.addEventListener('prerenderingchange',start,{once:true});else start();
