const frame=document.getElementById('provider-game'),status=document.getElementById('status'),retry=document.getElementById('retry'),signin=document.getElementById('signin'),message=document.getElementById('message'),wallet=document.getElementById('wallet'),balance=document.getElementById('wallet-balance'),modeLabel=document.getElementById('mode'),account=document.getElementById('account');
const match=/^\/games\/csa_([a-z0-9_-]{1,64})\/?$/.exec(location.pathname),POLL_MS=30000;
const reasons={WALLET_CONNECTION_PENDING:'Your ETB wallet connection is temporarily unavailable. Please retry.',WALLET_BACKEND_PENDING:'Your ETB wallet connection is temporarily unavailable. Please retry.',CSA_WALLET_UNAVAILABLE:'Your ETB wallet connection is temporarily unavailable. Please retry.',PROVIDER_CREDIT_REQUIRED:'ETB play is temporarily unavailable. Your account balance remains in your wallet. Please retry later.',INSUFFICIENT_CREDIT:'ETB play is temporarily unavailable. Your account balance remains in your wallet. Please retry later.',PLAYER_CONTACT_REQUIRED:'Open your existing Account → Profile, complete your email and international phone, save, then retry Play Now.',PLAYER_PROFILE_INCOMPLETE:'Your account details could not be confirmed. Please retry.',PLAYER_PROFILE_UNAVAILABLE:'Your account balance could not be verified. Please retry.',PLAYER_WALLET_UNAVAILABLE:'Your account balance could not be verified. Please retry.',PLAYER_SESSION_UNAVAILABLE:'Your account sign-in could not be verified. Please retry.',PLAYER_LOGIN_REQUIRED:'Sign in to play with your ETB wallet.',ACTIVE_PLAYER_SESSION_REQUIRED:'Your sign-in has expired. Sign in again to use your ETB wallet.',GAME_NOT_FOUND:'Game not found.'};
let busy=false,disposed=false,context=null,activeLaunch=null,pollTimer=null,lastContextAt=0,controller=null,balanceController=null;
const formatBalance=value=>{const minor=BigInt(value);return new Intl.NumberFormat('en-US',{maximumFractionDigits:0}).format(minor/100n)+'.'+String(minor%100n).padStart(2,'0')+' ETB';};
const failure=(code,details={})=>Object.assign(Error(code||'GAME_CONNECTION_UNAVAILABLE'),{code:code||'GAME_CONNECTION_UNAVAILABLE',missing:details.missing});
function showMessage(text,{retryable=true,login=false,profile=false,code=''}={}){status.textContent=text;status.dataset.errorCode=code;message.hidden=false;retry.hidden=!retryable;signin.hidden=!login;account.hidden=!profile;}
function stopPolling(){if(pollTimer!==null)clearTimeout(pollTimer);pollTimer=null;}
function schedulePolling(){stopPolling();if(disposed||!context?.authenticated||document.visibilityState==='hidden')return;pollTimer=setTimeout(()=>void refreshBalance(),Math.max(0,POLL_MS-(Date.now()-lastContextAt)));}
function validateContext(data){
 if(!data||data.game_id!==match[1]||data.currency!=='ETB'||typeof data.authenticated!=='boolean'||!['real','blocked'].includes(data.launch_mode))throw failure('PLAYER_PROFILE_UNAVAILABLE');
 if(data.balance_minor!==null&&(!Number.isSafeInteger(data.balance_minor)||data.balance_minor<0))throw failure('PLAYER_PROFILE_UNAVAILABLE');
 if(!data.authenticated&&(data.launch_mode==='real'||data.balance_minor!==null)||data.launch_mode==='real'&&data.balance_minor===null)throw failure('PLAYER_PROFILE_UNAVAILABLE');
 return data;
}
function displayContext(data){
 context=data;wallet.hidden=!data.authenticated;document.body.classList.toggle('has-wallet',data.authenticated);balance.textContent=data.balance_minor===null?'Balance unavailable':formatBalance(data.balance_minor);
 if(data.game_name){document.getElementById('title').textContent=data.game_name;document.title=data.game_name+' · ZPLAY';frame.title=data.game_name;}
 if(!activeLaunch)modeLabel.textContent=data.authenticated?'ETB':'SIGN IN';
 schedulePolling();
}
async function requestContext(signal){
 lastContextAt=Date.now();const response=await fetch('/api/csa/play-context?game_id='+encodeURIComponent(match[1]),{credentials:'same-origin',cache:'no-store',signal});const data=await response.json().catch(()=>null);if(!response.ok)throw failure(data?.error);return validateContext(data);
}
async function launch(signal){
 const response=await fetch('/api/csa/launch',{method:'POST',credentials:'same-origin',headers:{'content-type':'application/json'},body:JSON.stringify({game_id:match[1],mode:'real',device:matchMedia('(max-width:700px)').matches?'mobile':'desktop'}),signal});const data=await response.json().catch(()=>null);
 if(!response.ok)throw failure(data?.error,data||{});if(data?.currency!=='ETB'||data.demo!==false)throw failure('GAME_CONNECTION_UNAVAILABLE');
 let url;try{url=new URL(data.launch_url);}catch{throw failure('GAME_CONNECTION_UNAVAILABLE');}if(url.protocol!=='https:'||url.username||url.password||url.hostname!=='api.casinosoftwareaggregator.com'&&url.origin!==location.origin)throw failure('GAME_CONNECTION_UNAVAILABLE');
 if(disposed)return;activeLaunch='real';modeLabel.textContent='ETB';if(data.game_name){document.getElementById('title').textContent=data.game_name;document.title=data.game_name+' · ZPLAY';frame.title=data.game_name;}
 frame.src=url.href;frame.hidden=false;message.hidden=true;retry.hidden=true;signin.hidden=true;account.hidden=true;
}
async function open(){
 if(busy||disposed||!match)return;busy=true;retry.disabled=true;account.hidden=true;stopPolling();controller=new AbortController();const timeout=setTimeout(()=>controller?.abort(),25000);showMessage('Checking your ETB account…',{retryable:false});
 try{
  const data=await requestContext(controller.signal);if(disposed)return;displayContext(data);
  if(!data.authenticated){showMessage(reasons.PLAYER_LOGIN_REQUIRED,{retryable:false,login:true,code:'PLAYER_LOGIN_REQUIRED'});return;}
  if(data.launch_mode==='blocked'){showMessage(reasons[data.reason]||'ETB play is temporarily unavailable. Please retry.',{code:data.reason});return;}
  await launch(controller.signal);
 }catch(error){
  if(!disposed&&!activeLaunch)modeLabel.textContent='UNAVAILABLE';
  if(!disposed){const login=['PLAYER_LOGIN_REQUIRED','ACTIVE_PLAYER_SESSION_REQUIRED'].includes(error.code);const contactText=error.code==='PLAYER_CONTACT_REQUIRED'&&error.missing?.length===1?(error.missing[0]==='email'?'Add your email in your existing Account → Profile, save, then retry Play Now.':'Check your phone and country in your existing Account → Profile, save, then retry Play Now.'):null;showMessage(contactText||reasons[error.code]||'The game could not open. Please retry.',{retryable:!login,login,profile:error.code==='PLAYER_CONTACT_REQUIRED',code:error.code||'GAME_CONNECTION_UNAVAILABLE'});}
 }finally{clearTimeout(timeout);controller=null;busy=false;retry.disabled=false;schedulePolling();}
}
async function refreshBalance(){
 pollTimer=null;if(disposed||busy||!context?.authenticated||document.visibilityState==='hidden')return;const refreshController=new AbortController();balanceController=refreshController;const timeout=setTimeout(()=>refreshController.abort(),10000);
 try{const data=await requestContext(refreshController.signal);if(disposed)return;displayContext(data);if(!activeLaunch&&data.launch_mode==='real'&&account.hidden)showMessage('Your ETB wallet is ready. Tap Retry to open the game.');}
 catch{if(!disposed&&context?.authenticated)balance.textContent='Refresh unavailable';}
 finally{clearTimeout(timeout);balanceController=null;schedulePolling();}
}
if(match)signin.href='/?return_to='+encodeURIComponent(location.pathname);
retry.addEventListener('click',()=>void open());
document.getElementById('fullscreen').addEventListener('click',()=>{if(document.fullscreenElement)void document.exitFullscreen();else void(frame.hidden?document.documentElement:frame).requestFullscreen().catch(()=>{});});
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')stopPolling();else schedulePolling();});
window.addEventListener('pagehide',()=>{disposed=true;stopPolling();controller?.abort();balanceController?.abort();});window.addEventListener('pageshow',event=>{if(event.persisted){disposed=false;schedulePolling();}});
if(match)void open();else showMessage('Game not found.',{retryable:false,code:'GAME_NOT_FOUND'});
