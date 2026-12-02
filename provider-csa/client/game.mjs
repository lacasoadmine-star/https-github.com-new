const $=id=>document.getElementById(id),status=$('status'),retry=$('retry'),signin=$('signin'),loader=$('loader'),stage=$('stage');
const match=/^\/games\/csa_([a-z0-9_-]{1,64})\/?$/.exec(location.pathname),RETRY_MS=[750,2000,5000];
const temporary=new Set(['NETWORK_ERROR','WALLET_CONNECTION_PENDING','WALLET_BACKEND_PENDING','CSA_WALLET_UNAVAILABLE','PROVIDER_CONNECTION_UNAVAILABLE','PROVIDER_UNAVAILABLE','PLAYER_SESSION_UNAVAILABLE','PLAYER_PROFILE_UNAVAILABLE']);
let busy=false,disposed=false,active=false,frameTimer=null,retryTimer=null,retryAttempt=0,controller=null;
const failure=code=>Object.assign(Error(code||'NETWORK_ERROR'),{code:code||'NETWORK_ERROR'});
function state(value,code=''){
 document.body.dataset.state=value;status.dataset.errorCode=code;loader.hidden=value!=='loading';$('message').hidden=value==='playing';stage.hidden=value!=='playing';retry.hidden=value!=='idle';signin.hidden=value!=='login';
 status.textContent=value==='loading'?'Loading game':value==='login'?'Sign in to play':value==='idle'?'Play connection paused':'';
}
function stopRetry(){if(retryTimer!==null)clearTimeout(retryTimer);retryTimer=null;}
function autoRetry(code){if(!temporary.has(code)||retryAttempt>=RETRY_MS.length||document.visibilityState==='hidden'||navigator.onLine===false)return false;stopRetry();retryTimer=setTimeout(()=>{retryTimer=null;void open(false);},RETRY_MS[retryAttempt++]);return true;}
function validateContext(data){
 if(!data||data.game_id!==match[1]||data.currency!=='ETB'||typeof data.authenticated!=='boolean'||!['real','blocked'].includes(data.launch_mode))throw failure('PLAYER_PROFILE_UNAVAILABLE');
 if(data.balance_minor!==null&&(!Number.isSafeInteger(data.balance_minor)||data.balance_minor<0))throw failure('PLAYER_PROFILE_UNAVAILABLE');
 if(!data.authenticated&&(data.launch_mode==='real'||data.balance_minor!==null)||data.launch_mode==='real'&&data.balance_minor===null)throw failure('PLAYER_PROFILE_UNAVAILABLE');return data;
}
async function open(manual=true){
 if(busy||disposed||active||!match)return;if(manual)retryAttempt=0;stopRetry();busy=true;retry.disabled=true;controller=new AbortController();const timeout=setTimeout(()=>controller?.abort(),25000);state('loading');
 try{
  const response=await fetch('/api/csa/play-context?game_id='+encodeURIComponent(match[1]),{credentials:'same-origin',cache:'no-store',signal:controller.signal}),data=await response.json().catch(()=>null);if(!response.ok)throw failure(data?.error);const account=validateContext(data);if(disposed)return;
  if(!account.authenticated){state('login','PLAYER_LOGIN_REQUIRED');return;}
  if(account.launch_mode==='blocked')throw failure(account.reason);
  if(account.game_name){$('title').textContent=account.game_name;document.title=account.game_name+' · ZPLAY';}
  const launch=await fetch('/api/csa/launch',{method:'POST',credentials:'same-origin',headers:{'content-type':'application/json'},body:JSON.stringify({game_id:match[1],mode:'real',device:matchMedia('(max-width:700px)').matches?'mobile':'desktop'}),signal:controller.signal}),game=await launch.json().catch(()=>null);if(!launch.ok)throw failure(game?.error);if(game?.currency!=='ETB'||game.demo!==false)throw failure('GAME_CONNECTION_UNAVAILABLE');
  let url;try{url=new URL(game.launch_url);}catch{throw failure('GAME_CONNECTION_UNAVAILABLE');}if(url.protocol!=='https:'||url.username||url.password||url.hostname!=='api.casinosoftwareaggregator.com'&&url.origin!==location.origin)throw failure('GAME_CONNECTION_UNAVAILABLE');
  // The provider documents an embedded native game on the existing site's
  // Play route. Its own ETB controls read the canonical wallet via callbacks.
  // Never add a second balance, demo session, dashboard or confirmation.
  if(!disposed){const frame=document.createElement('iframe');frame.title=account.game_name||'Game';frame.allow='autoplay; fullscreen';frame.allowFullscreen=true;frame.referrerPolicy='strict-origin-when-cross-origin';frame.addEventListener('load',()=>{if(frameTimer)clearTimeout(frameTimer);frameTimer=null;if(!disposed)state('playing');},{once:true});frame.addEventListener('error',()=>{active=false;if(frameTimer)clearTimeout(frameTimer);frameTimer=null;if(!disposed)state('idle','GAME_CONNECTION_UNAVAILABLE');},{once:true});active=true;frame.src=url.href;stage.replaceChildren(frame);stage.hidden=false;frameTimer=setTimeout(()=>{frameTimer=null;if(!disposed){active=false;frame.remove();state('idle','GAME_CONNECTION_UNAVAILABLE');}},25000);}
 }catch(error){if(!disposed){const code=error.code||'NETWORK_ERROR',login=['PLAYER_LOGIN_REQUIRED','ACTIVE_PLAYER_SESSION_REQUIRED'].includes(code);if(login)state('login',code);else if(autoRetry(code))state('loading',code);else state('idle',code);}}
 finally{clearTimeout(timeout);controller=null;busy=false;retry.disabled=false;}
}
if(match)signin.href='/?return_to='+encodeURIComponent(location.pathname);
retry.addEventListener('click',()=>void open());
window.addEventListener('online',()=>{if(!disposed&&!busy)void open();});
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')stopRetry();else if(!disposed&&!busy&&temporary.has(status.dataset.errorCode))void open();});
window.addEventListener('pagehide',()=>{disposed=true;stopRetry();controller?.abort();if(frameTimer)clearTimeout(frameTimer);frameTimer=null;});window.addEventListener('pageshow',event=>{if(event.persisted){disposed=false;if(!active)void open();}});
if(location.hostname==='superwin-player.apdiy61.workers.dev')location.replace('https://play.superwinn.net'+location.pathname+location.search+location.hash);else if(match)void open();else{state('idle','GAME_NOT_FOUND');retry.hidden=true;}
