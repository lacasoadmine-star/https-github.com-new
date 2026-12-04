const $=id=>document.getElementById(id),status=$('status'),retry=$('retry'),signin=$('signin');
const match=/^\/games\/csa_([a-z0-9_-]{1,64})\/?$/.exec(location.pathname),RETRY_MS=[750,2000,5000];
const temporary=new Set(['NETWORK_ERROR','WALLET_CONNECTION_PENDING','WALLET_BACKEND_PENDING','CSA_WALLET_UNAVAILABLE','PROVIDER_CONNECTION_UNAVAILABLE','PROVIDER_UNAVAILABLE','PLAYER_SESSION_UNAVAILABLE','PLAYER_PROFILE_UNAVAILABLE']);
let busy=false,disposed=false,active=false,retryTimer=null,retryAttempt=0,controller=null;
const failure=code=>Object.assign(Error(code||'NETWORK_ERROR'),{code:code||'NETWORK_ERROR'});
function state(value,code=''){
 document.body.dataset.state=value;status.dataset.errorCode=code;retry.hidden=value!=='idle';signin.hidden=value!=='login';
 status.textContent=value==='loading'?'Loading game':value==='login'?'Sign in to play':value==='idle'?'Play connection paused':'';
 if(value==='idle'&&['PLAYER_CONTACT_REQUIRED','PLAYER_PROFILE_INCOMPLETE','EMAIL_REQUIRED'].includes(code))status.textContent='The game provider requires verified player details. Contact support.';
 status.classList.toggle('sr-only',value!=='idle');
}
function stopRetry(){if(retryTimer!==null)clearTimeout(retryTimer);retryTimer=null;}
// A Play tap may create an authenticated provider session. Never submit a second
// launch automatically: a transient failure requires an explicit Retry tap.
function autoRetry(_code){return false;}
async function open(manual=true){
 if(busy||disposed||active||!match)return;if(manual)retryAttempt=0;stopRetry();busy=true;retry.disabled=true;controller=new AbortController();const timeout=setTimeout(()=>controller?.abort(),25000);state('loading');
 try{
  // Launch already authenticates the original cookie and canonical wallet on
  // the server. A second browser preflight delayed Play and could block a
  // valid launch on an unrelated context read. Never duplicate that gate here.
  const launch=await fetch('/api/csa/launch',{method:'POST',credentials:'same-origin',headers:{'content-type':'application/json'},body:JSON.stringify({game_id:match[1],mode:'real',device:matchMedia('(max-width:700px)').matches?'mobile':'desktop'}),signal:controller.signal}),game=await launch.json().catch(()=>null);if(!launch.ok)throw failure(game?.error);if(game?.currency!=='ETB'||game.demo!==false)throw failure('GAME_CONNECTION_UNAVAILABLE');
  if(disposed)return;
  const gameName=typeof game.game_name==='string'?game.game_name.trim():'';if(gameName){$('title').textContent=gameName;document.title=gameName+' · Nextwin games';}
  let url;try{url=new URL(game.launch_url);}catch{throw failure('GAME_CONNECTION_UNAVAILABLE');}if(url.protocol!=='https:'||url.username||url.password||!(url.hostname==='api.casinosoftwareaggregator.com'||url.origin===location.origin||(url.hostname==='eu-server.ssgportal.com'&&url.pathname==='/GameLauncher/Loader.aspx')))throw failure('GAME_CONNECTION_UNAVAILABLE');
  // Fallback for browsers without document Fetch Metadata. Use the same tab
  // and real session URL; the studio renders its own loading and game UI.
  if(!disposed){active=true;location.replace(url.href);}
 }catch(error){if(!disposed){const code=error.code||'NETWORK_ERROR',login=['PLAYER_LOGIN_REQUIRED','ACTIVE_PLAYER_SESSION_REQUIRED'].includes(code);if(login){disposed=true;location.replace('/?view=games&return_to='+encodeURIComponent(location.pathname));}else if(autoRetry(code))state('loading',code);else state('idle',code);}}
 finally{clearTimeout(timeout);controller=null;busy=false;retry.disabled=false;}
}
if(match)signin.href='/?view=games&return_to='+encodeURIComponent(location.pathname);
retry.addEventListener('click',()=>void open());
// Network reconnection must not silently create a second provider session.
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')stopRetry();});
window.addEventListener('pagehide',()=>{disposed=true;stopRetry();controller?.abort();});window.addEventListener('pageshow',event=>{if(event.persisted){disposed=false;active=false;if(document.body.dataset.state==='loading')state('idle','RETRY_REQUIRED');}});
function start(){const initial=document.body.dataset.initialState;if(!match){state('idle','GAME_NOT_FOUND');retry.hidden=true;}else if(initial==='login'){disposed=true;location.replace('/?view=games&return_to='+encodeURIComponent(location.pathname));}else if(initial==='idle'){const code=document.body.dataset.initialError||'';state(initial,code);if(autoRetry(code))state('loading',code);}else void open();}
if(document.prerendering)document.addEventListener('prerenderingchange',start,{once:true});else start();
