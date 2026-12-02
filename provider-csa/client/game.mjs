const $=id=>document.getElementById(id),frame=$('provider-game'),status=$('status'),retry=$('retry'),signin=$('signin'),message=$('message'),wallet=$('wallet'),balance=$('wallet-balance'),modeLabel=$('mode'),loader=$('loader');
const match=/^\/games\/csa_([a-z0-9_-]{1,64})\/?$/.exec(location.pathname),POLL_MS=30000,RETRY_MS=[750,2000,5000];
const temporary=new Set(['NETWORK_ERROR','WALLET_CONNECTION_PENDING','WALLET_BACKEND_PENDING','CSA_WALLET_UNAVAILABLE','PROVIDER_CONNECTION_UNAVAILABLE','PROVIDER_UNAVAILABLE','PLAYER_SESSION_UNAVAILABLE','PLAYER_PROFILE_UNAVAILABLE']);
let busy=false,disposed=false,context=null,activeLaunch=null,pollTimer=null,retryTimer=null,retryAttempt=0,lastContextAt=0,controller=null,balanceController=null;
const failure=code=>Object.assign(Error(code||'NETWORK_ERROR'),{code:code||'NETWORK_ERROR'});
const formatBalance=value=>{const minor=BigInt(value);return new Intl.NumberFormat('en-US',{maximumFractionDigits:0}).format(minor/100n)+'.'+String(minor%100n).padStart(2,'0')+' ETB';};
function state(value,code=''){
 document.body.dataset.state=value;status.dataset.errorCode=code;message.hidden=value==='playing';loader.hidden=value!=='loading';retry.hidden=value!=='idle';signin.hidden=value!=='login';
 status.textContent=value==='loading'?'Loading game':value==='login'?'Sign in to play':value==='idle'?'Play connection paused':'';
 retry.setAttribute('aria-label',value==='idle'?'Play game':'Play');
}
function stopPolling(){if(pollTimer!==null)clearTimeout(pollTimer);pollTimer=null;}
function stopRetry(){if(retryTimer!==null)clearTimeout(retryTimer);retryTimer=null;}
function schedulePolling(){stopPolling();if(disposed||!activeLaunch||!context?.authenticated||document.visibilityState==='hidden')return;pollTimer=setTimeout(()=>void refreshBalance(),Math.max(0,POLL_MS-(Date.now()-lastContextAt)));}
function autoRetry(code){
 if(!temporary.has(code)||retryAttempt>=RETRY_MS.length||document.visibilityState==='hidden'||navigator.onLine===false)return false;
 stopRetry();retryTimer=setTimeout(()=>{retryTimer=null;void open(false);},RETRY_MS[retryAttempt++]);return true;
}
function validateContext(data){
 if(!data||data.game_id!==match[1]||data.currency!=='ETB'||typeof data.authenticated!=='boolean'||!['real','blocked'].includes(data.launch_mode))throw failure('PLAYER_PROFILE_UNAVAILABLE');
 if(data.balance_minor!==null&&(!Number.isSafeInteger(data.balance_minor)||data.balance_minor<0))throw failure('PLAYER_PROFILE_UNAVAILABLE');
 if(!data.authenticated&&(data.launch_mode==='real'||data.balance_minor!==null)||data.launch_mode==='real'&&data.balance_minor===null)throw failure('PLAYER_PROFILE_UNAVAILABLE');return data;
}
function displayContext(data){
 context=data;wallet.hidden=!data.authenticated;document.body.classList.toggle('has-wallet',data.authenticated);balance.textContent=data.balance_minor===null?'—':formatBalance(data.balance_minor);balance.removeAttribute('data-stale');
 if(data.game_name){$('title').textContent=data.game_name;document.title=data.game_name+' · ZPLAY';frame.title=data.game_name;}
 if(!activeLaunch)modeLabel.textContent=data.authenticated?'ETB':'';
 schedulePolling();
}
async function requestContext(signal){
 lastContextAt=Date.now();const response=await fetch('/api/csa/play-context?game_id='+encodeURIComponent(match[1]),{credentials:'same-origin',cache:'no-store',signal});const data=await response.json().catch(()=>null);if(!response.ok)throw failure(data?.error);return validateContext(data);
}
async function launch(signal){
 const response=await fetch('/api/csa/launch',{method:'POST',credentials:'same-origin',headers:{'content-type':'application/json'},body:JSON.stringify({game_id:match[1],mode:'real',device:matchMedia('(max-width:700px)').matches?'mobile':'desktop'}),signal});const data=await response.json().catch(()=>null);
 if(!response.ok)throw failure(data?.error);if(data?.currency!=='ETB'||data.demo!==false)throw failure('GAME_CONNECTION_UNAVAILABLE');
 let url;try{url=new URL(data.launch_url);}catch{throw failure('GAME_CONNECTION_UNAVAILABLE');}if(url.protocol!=='https:'||url.username||url.password||url.hostname!=='api.casinosoftwareaggregator.com'&&url.origin!==location.origin)throw failure('GAME_CONNECTION_UNAVAILABLE');
 if(disposed)return;activeLaunch='real';modeLabel.textContent='ETB';document.body.classList.add('playing');
 if(data.game_name){$('title').textContent=data.game_name;document.title=data.game_name+' · ZPLAY';frame.title=data.game_name;}
 frame.src=url.href;frame.hidden=false;state('playing');
}
async function open(manual=true){
 if(busy||disposed||!match)return;if(manual)retryAttempt=0;stopRetry();busy=true;retry.disabled=true;stopPolling();controller=new AbortController();const timeout=setTimeout(()=>controller?.abort(),25000);state('loading');
 try{
  const data=await requestContext(controller.signal);if(disposed)return;displayContext(data);
  if(!data.authenticated){state('login','PLAYER_LOGIN_REQUIRED');return;}
  if(data.launch_mode==='blocked')throw failure(data.reason);
  await launch(controller.signal);
 }catch(error){
  if(!disposed){const code=error.code||'NETWORK_ERROR',login=['PLAYER_LOGIN_REQUIRED','ACTIVE_PLAYER_SESSION_REQUIRED'].includes(code);if(login)state('login',code);else if(autoRetry(code))state('loading',code);else state('idle',code);}
 }finally{clearTimeout(timeout);controller=null;busy=false;retry.disabled=false;schedulePolling();}
}
async function refreshBalance(){
 pollTimer=null;if(disposed||busy||!activeLaunch||!context?.authenticated||document.visibilityState==='hidden')return;balanceController=new AbortController();const timeout=setTimeout(()=>balanceController?.abort(),10000);
 try{const data=await requestContext(balanceController.signal);if(disposed)return;displayContext(data);if(!data.authenticated){activeLaunch=null;frame.hidden=true;frame.removeAttribute('src');document.body.classList.remove('playing');state('login','PLAYER_LOGIN_REQUIRED');}}
 catch{if(!disposed)balance.dataset.stale='true';}
 finally{clearTimeout(timeout);balanceController=null;schedulePolling();}
}
if(match)signin.href='/?return_to='+encodeURIComponent(location.pathname);
retry.addEventListener('click',()=>void open());
$('fullscreen').addEventListener('click',()=>{if(document.fullscreenElement)void document.exitFullscreen();else void(frame.hidden?document.documentElement:frame).requestFullscreen().catch(()=>{});});
const online=()=>{if(!disposed&&!busy&&!activeLaunch)void open();};window.addEventListener('online',online);
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden'){stopPolling();stopRetry();}else if(!disposed){if(!activeLaunch&&context?.authenticated&&temporary.has(status.dataset.errorCode))void open();else schedulePolling();}});
window.addEventListener('pagehide',()=>{disposed=true;stopPolling();stopRetry();controller?.abort();balanceController?.abort();});window.addEventListener('pageshow',event=>{if(event.persisted){disposed=false;if(activeLaunch)schedulePolling();else void open();}});
if(match)void open();else{state('idle','GAME_NOT_FOUND');retry.hidden=true;}
