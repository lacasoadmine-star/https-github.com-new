import{loadAtlas}from'./atlas.mjs';import{Presentation}from'./presentation.mjs';import{Session,transport,money}from'./session.mjs';import{createAudio}from'./audio.mjs';
const status=document.querySelector('#status'),recover=document.querySelector('#recover'),signin=document.querySelector('#signin'),dialog=document.querySelector('#menu'),body=document.querySelector('#menu-body'),tabs=document.querySelector('#tabs');
if(signin){signin.href='/?login=1&return=%2Fzplay74%2Fmulti-hot-10%2F';signin.textContent='Sign in to ZPLAY';}
let view,session,sounds,busy=false,autoRemaining=0,autoChoice=100,autoStart=0n,effects=false,music=false,turbo=false,stopRequested=false,lastResult=null;
let uiEpoch=0,menuEpoch=0,autoTimer=null,connection=null,needsReconnect=true,pageActive=true,focused=document.hasFocus?.()??true;
const limits={win:null,loss:null,gain:null};
const message=text=>status.textContent=text;
function button(text,action,parent=body){const b=document.createElement('button');b.textContent=text;b.onclick=action;parent.append(b);return b}
const active=()=>pageActive&&!document.hidden&&focused;
const flow=()=>({epoch:uiEpoch,binding:session.binding()});
const current=owner=>owner?.epoch===uiEpoch&&session.isCurrent(owner.binding);
function stopAuto(){autoRemaining=0;clearTimeout(autoTimer);autoTimer=null;}
function update(){
 const account=session?.account;if(!account||!view)return;
 if(needsReconnect||['DISCONNECTED','CONNECTING'].includes(session.phase)){view.set({enabled:false,gambleAvailable:false});recover.hidden=!session.pending;return;}
 if(['READY','WAITING_FOR_RESULT'].includes(session.phase))selectAvailableBet();
 const enabled=active()&&!needsReconnect&&!connection&&!busy&&session.phase==='READY';
 view.set({balance:account.balance,currency:account.currency,enabled,gambleAvailable:enabled&&!!account.round?.gamble?.available});recover.hidden=!session.pending;
}
function applyActivity(){
 const available=active()&&!needsReconnect&&!connection&&session&& !['DISCONNECTED','CONNECTING'].includes(session.phase);
 if(available){view?.resume();sounds?.setSuspended(false);}else{view?.pause();sounds?.setSuspended(true);}
 if(!active())stopAuto();update();
 if(active()&&needsReconnect&&!connection&&session)void connect();
}
function handoff(reason='SESSION_CHANGED'){
 uiEpoch++;menuEpoch++;stopAuto();busy=false;connection=null;needsReconnect=true;lastResult=null;
 session?.invalidate(reason);view?.cancelPresentation();sounds?.stop();
 view?.set({enabled:false,balance:'—',win:'0.00',winLines:[],gambleAvailable:false});
 recover.hidden=true;if(dialog.open)dialog.close();message('Refreshing your account…');applyActivity();
}
function requireCurrent(owner){if(current(owner))return true;if(owner?.epoch===uiEpoch)handoff();return false;}
function failure(error,owner=null){
 if(owner&&owner.epoch!==uiEpoch)return;
 if(error.stale||error.code==='STALE_RESPONSE'||error.message==='ACCOUNT_CHANGED'||owner&&(owner.binding?.generation!==session.generation||owner.binding?.sessionGuard!==session.account?.sessionGuard)){handoff();return;}
 stopAuto();busy=false;view?.cancelPresentation();sounds?.stop();recover.hidden=!session?.pending;
 signin.hidden=![401,403].includes(error.status)&&!/SESSION|PENDING_MISMATCH|HTTP_401|HTTP_403/.test(error.message);
 const rejected={HOUSE_RESERVE_INSUFFICIENT:'This spin was not accepted. Please try again.',INSUFFICIENT_FUNDS:'Your balance is too low for this bet.',MINIMUM_BET_ONE_ETB:'Choose a bet of at least 1.00 ETB.'};
 message(session?.pending?'The round is pending. Check its status before playing again.':!signin.hidden?'Sign in through ZPLAY to play.':rejected[error.code||error.message]||(error.definiteRejection?'This action was not accepted. Please try again.':'Game unavailable. '+error.message));
 // A definite refusal leaves no pending request and can return to READY.
 // Ambiguous outcomes remain guarded by the session's recovery phase.
 update();if(session?.phase!=='READY')view?.set({enabled:false});applyActivity();
}
function selectAvailableBet(){
 if(session.pending&&session.pending.kind!=='gamble'){view.set({bet:session.pending.bet});return;}
 if(!session.account.game.betLevels.includes(view.model.bet))view.set({bet:session.account.game.betLevels[0]});
}
function connect({preserveMedia=false}={}){
 if(connection)return connection;
 const epoch=++uiEpoch,previousGuard=session?.account?.sessionGuard;stopAuto();busy=false;needsReconnect=false;
 if(!preserveMedia){view?.cancelPresentation();sounds?.stop();}
 signin.hidden=true;view?.set({enabled:false});
 const task=(async()=>{
  await Promise.resolve();
  try{await session.connect();if(epoch!==uiEpoch)return false;if(previousGuard&&previousGuard!==session.account.sessionGuard){lastResult=null;menuEpoch++;if(dialog.open)dialog.close();view.cancelPresentation();sounds.stop();view.set({win:'0.00',winLines:[],gambleAvailable:false});}selectAvailableBet();update();message(session.phase==='READY'?'':session.pending?'A previous round is pending.':'This game is currently unavailable.');return true;}
  catch(error){if(epoch===uiEpoch&&!error.stale)failure(error);return false;}
  finally{if(connection===task){connection=null;applyActivity();}}
 })();connection=task;applyActivity();return task;
}
async function finishRound(owner){
 if(!requireCurrent(owner))return false;
 const completion=session.finish();owner.binding=session.binding();
 await completion;if(!requireCurrent(owner))return false;
 selectAvailableBet();update();return true;
}
async function reveal(result,owner){
 if(!requireCurrent(owner))return false;
 lastResult=result;view.set({wheel:result.wheelMultiplier,win:'0.00',winLines:[],balance:session.account.balance});sounds.play('Spin.mp3');
 const settled=await new Promise(resolve=>{view.onSettled=resolve;view.animate(result.grid,turbo?[700,800,900,1000,1100]:[1600,1850,2100,2350,2600]);if(stopRequested)view.stop();});
 if(!requireCurrent(owner)||settled===false)return false;
 sounds.stop('Spin.mp3');sounds.play('ReelStop5.mp3');view.set({win:result.finalWin,winLines:result.winLines});
 if(money(result.finalWin)>0n){
  sounds.play('Win.mp3');message('WIN '+result.finalWin+' '+result.currency);
  if(money(result.finalWin)>=money(result.bet)*18n){const completed=await view.celebrate?.(result.finalWin);if(!requireCurrent(owner)||completed===false)return false;}
 }
 return finishRound(owner);
}
async function spin(){
 if(!active()||needsReconnect||connection)return;
 if(busy){if(view.reels.phase!=='READY')view.stop();else stopRequested=true;return;}
 if(session.phase!=='READY')return;
 const owner=flow();clearTimeout(autoTimer);autoTimer=null;busy=true;stopRequested=false;view.set({enabled:false,win:'0.00',winLines:[]});message('');
 try{
  const result=await session.spin(view.model.bet);if(!requireCurrent(owner))return;
  if(!await reveal(result,owner)||!requireCurrent(owner))return;
  busy=false;update();
  if(autoRemaining>0){
   autoRemaining--;const now=money(session.account.balance);
   if((limits.win!==null&&money(result.finalWin)>=limits.win)||(limits.loss!==null&&autoStart-now>=limits.loss)||(limits.gain!==null&&now-autoStart>=limits.gain))stopAuto();
   if(autoRemaining>0)autoTimer=setTimeout(()=>{autoTimer=null;if(current(owner)&&autoRemaining>0&&active())void spin();},350);
  }
 }catch(error){failure(error,owner);}finally{if(owner.epoch===uiEpoch){busy=false;update();}}
}
function open(title,section){stopAuto();menuEpoch++;body.replaceChildren();document.querySelector('#menu-title').textContent=title;tabs.hidden=!['rules','settings','history'].includes(section);for(const t of tabs.children)t.classList.toggle('active',t.dataset.tab===section);if(!dialog.open)dialog.showModal();}
function settings(){open('Settings','settings');for(const[key,label]of[['effects','Sound Effects'],['music','Background Music'],['full','Full Screen']]){const row=document.createElement('label');row.className='setting';row.textContent=label;const input=document.createElement('input');input.type='checkbox';input.checked=key==='effects'?effects:key==='music'?music:!!document.fullscreenElement;input.onchange=async()=>{if(key==='full'){try{input.checked?await document.documentElement.requestFullscreen():await document.exitFullscreen()}catch{input.checked=!!document.fullscreenElement}return}if(key==='effects')effects=input.checked;else music=input.checked;sounds.set(effects,music);view.set({sound:effects||music})};row.append(input);body.append(row)}}
function rules(){open('10 Lines Fixed','rules');const m=session.account?.game;if(!m){body.textContent='Sign in to load the game rules.';return}const table=document.createElement('table');const header=table.insertRow();for(const text of['Symbol','3','4','5'])header.insertCell().textContent=text;for(const[symbol,pays]of Object.entries(m.paytable)){const row=table.insertRow();for(const text of[symbol,...[3,4,5].map(n=>pays[n]??'—')])row.insertCell().textContent=text}body.append(table);const p=document.createElement('p');p.textContent='10 fixed paylines. The selected total bet is divided across the lines. The multiplier applies to winning lines. Available bets and payouts are supplied by ZPLAY.';body.append(p)}
async function history(){open('History','history');const owner=flow(),menu=menuEpoch;body.textContent='Loading…';try{const data=await transport()('/api/slots/rounds');if(!current(owner)||menu!==menuEpoch||!dialog.open)return;if(!Array.isArray(data.items))throw Error('INVALID_HISTORY');body.replaceChildren();const table=document.createElement('table');table.className='history';for(const item of data.items.slice(0,30)){const row=table.insertRow();for(const value of[item.created_at??'',item.game_id??'',item.bet??'',item.win??''])row.insertCell().textContent=String(value)}if(!data.items.length)body.textContent='No rounds yet.';else body.append(table)}catch{if(current(owner)&&menu===menuEpoch&&dialog.open)body.textContent='History is unavailable.'}}
function betMenu(){if(busy||session.phase!=='READY')return;open('Bet','bet');const list=document.createElement('div');list.className='bets';for(const bet of session.account.game.betLevels)button(bet+' '+session.account.currency,()=>{view.set({bet});dialog.close()},list);body.append(list)}
function autoMenu(){if(autoRemaining>0){autoRemaining=0;message('Autoplay stopped');return}if(busy||session.phase!=='READY')return;open('Autoplay','auto');const owner=flow(),menu=menuEpoch;const counts=document.createElement('div');counts.className='auto-counts';for(const count of[25,50,100,500,1000]){const b=button(String(count),()=>{autoChoice=count;for(const c of counts.children)c.classList.toggle('active',c===b)},counts);b.classList.toggle('active',count===autoChoice)}body.append(counts);const entries=[];for(const[key,text]of[['win','If a win reaches or exceeds'],['loss','If balance decreases'],['gain','If balance increases']]){const row=document.createElement('label');row.className='threshold';const check=document.createElement('input');check.type='checkbox';const input=document.createElement('input');input.type='number';input.min='0.01';input.step='0.01';row.append(check,text,input);body.append(row);entries.push({key,check,input})}button('START PLAY',()=>{if(!active()||busy||needsReconnect||connection||session.phase!=='READY'||!current(owner)||menu!==menuEpoch||!dialog.open)return;try{for(const e of entries){if(e.check.checked){const n=Number(e.input.value);if(!Number.isFinite(n)||n<=0)throw Error('Enter a positive stop amount');limits[e.key]=money(n.toFixed(2))}else limits[e.key]=null}autoStart=money(session.account.balance);autoRemaining=autoChoice;dialog.close();void spin()}catch(e){message(e.message)} }).className='start'}

async function settledGamble(result,owner){
 if(!requireCurrent(owner))return false;
 message(result.won?'WIN '+result.payout+' ETB':'No win');view.set({win:result.payout,balance:session.account.balance});
 if(!await finishRound(owner)||!requireCurrent(owner))return false;
 busy=false;update();if(dialog.open&&active())gambleMenu();return true;
}
function gambleMenu(){if(busy||session.phase!=='READY')return;open('Double or take win','gamble');const g=session.account.round?.gamble;if(g?.available){const row=document.createElement('div');row.className='gamble';for(const choice of['RED','BLACK'])button(choice,async()=>{if(busy||!active())return;const owner=flow();busy=true;stopAuto();for(const b of row.children)b.disabled=true;try{const result=await session.gamble(choice);if(requireCurrent(owner))await settledGamble(result,owner);}catch(error){if(owner.epoch===uiEpoch&&current(owner)&&dialog.open)dialog.close();failure(error,owner);}finally{if(owner.epoch===uiEpoch){busy=false;update();}}},row).className=choice.toLowerCase();body.append(row)}button('TAKE WIN',()=>{if(busy)return;view.set({win:'0.00',winLines:[]});dialog.close();message('');void connect();}).className='start'}
async function action(name){if(!active())return;sounds.unlock();sounds.play('Button.mp3');if(name==='spin'){void spin();return}if(name==='auto'){autoMenu();return}if(name==='bet'){betMenu();return}if(name==='menu'){rules();return}if(name==='sound'){effects=!effects;music=effects;sounds.set(effects,music);view.set({sound:effects});return}if(name==='turbo'){turbo=!turbo;view.set({turbo});return}if(name==='gamble'){gambleMenu();return}if(name==='collect'){if(busy)return;view.set({win:'0.00',winLines:[]});message('');await connect();return}}
document.querySelector('#close').onclick=()=>dialog.close();dialog.addEventListener('close',()=>menuEpoch++);
for(const tab of tabs.children)tab.onclick=()=>({rules,settings,history}[tab.dataset.tab]());
recover.onclick=async()=>{
 if(busy||!active()||connection)return;const owner=flow();busy=true;
 try{const kind=session.pending?.kind,result=await session.recover();if(!requireCurrent(owner))return;if(kind==='gamble')await settledGamble(result,owner);else await reveal(result,owner);}
 catch(error){failure(error,owner);}finally{if(owner.epoch===uiEpoch){busy=false;update();}}
};
function returnToPage(){
 if(active()&&session&&!busy&&session.phase==='READY'){needsReconnect=true;void connect({preserveMedia:true});return;}
 if(session?.phase==='DISCONNECTED')needsReconnect=true;applyActivity();
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden)focused=document.hasFocus?.()??focused;if(document.hidden)applyActivity();else returnToPage();});
window.addEventListener('blur',()=>{focused=false;applyActivity();});
window.addEventListener('focus',()=>{focused=true;returnToPage();});
window.addEventListener('pagehide',()=>{pageActive=false;applyActivity();});
window.addEventListener('pageshow',()=>{pageActive=true;focused=document.hasFocus?.()??focused;returnToPage();});
window.addEventListener('storage',event=>{if(!session||event.storageArea&&event.storageArea!==localStorage)return;if(event.key===null||event.key===session.key||event.key==='superwin.new74.002-multi-hot-10.pending.v1')handoff('SAVED_ACTION_CHANGED');});
try{const art=await loadAtlas();sounds=await createAudio();view=new Presentation(document.querySelector('#game'),art,action);view.set({balance:'—',bet:'—',currency:'ETB',enabled:false});session=new Session({request:transport(),storage:localStorage});applyActivity();await connect();}catch(error){failure(error);}
