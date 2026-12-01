import model from './native-model.mjs';
import {M40WalletAdapter} from './wallet.mjs';
import {createPr25MachineHost} from '../host.mjs';
import {verifyM40Model,verifyM40Receipt} from './receipt.mjs';
import {validateGamble} from '../../public/contract.mjs';
import {definitelyRejected} from '../../public/wallet.mjs';
import {createM40Envelope} from './native-envelope.mjs';
import {mountM40NativeMenu} from './native-menu.mjs';

verifyM40Model(model);
const api=new M40WalletAdapter(),host=createPr25MachineHost({machineId:model.id,model,verifyReceipt:verifyM40Receipt,api});
let current=null,remote=null,account=null,busy=false,connected=false,closed=false,gambleResult=null,sequence=0,offered=false;
const visible=()=>{const loader=document.querySelector?.('.loader-div'),sound=document.querySelector?.('.sound-popup');return !closed&&document.visibilityState!=='hidden'&&document.hasFocus()&&(!loader||loader.style.display==='none')&&(!sound||sound.style.display==='none');};
const status=document.getElementById('m40-status');
function fail(error){slot?.autoPlay?.stop();slot?.buttons?.spinUp();PostEventAllow=true;status.replaceChildren();const message=document.createElement('p');message.textContent=error.message;status.append(message);const retry=document.createElement('button');retry.textContent='Confirm saved round';retry.type='button';retry.addEventListener('click',()=>{status.hidden=true;void recover();},{once:true});if(connected)status.append(retry);else{const login=document.createElement('a');login.target='_top';login.href='/?returnTo='+encodeURIComponent('/games/'+model.id);login.textContent='Sign in';status.append(login);}status.hidden=false;}
async function sameAccount(){const latest=await api.session();if(latest.authenticated!==true||latest.currency!=='ETB'||latest.sessionId!==account?.sessionId)throw Error('Your account changed. Sign in again.');return latest;}
function canGamble(){return !!current&&!!remote?.round?.gamble?.available&&remote.round.result?.roundId===current.roundId;}
function finishPresentation(){const state=host.snapshot();if(state.phase==='PRESENTING'&&current&&!slot.box.spinning)host.finishPresentation(current.roundId);}
function display(option,{pendingWin=offered}={}){
 const balance=account.balance;
 const envelope=createM40Envelope({receipt:current,balance,bet:host.snapshot().bet,option,gamble:gambleResult,pendingWin,canGamble:canGamble(),stateVersion:++sequence});
 slot.dataIndex=0;slot.dataLoad(envelope,option);if(option==='Load'&&current){for(const key of slot.gameMultiplier.wheels)slot.gameMultiplier.info[key].rotation=[0,3,5,2,4,1][current.wheelMultiplier]*2*Math.PI/14;}PostEventAllow=true;status.hidden=true;
}
async function refresh(){account=await sameAccount();remote=await api.state(model.id,{allowBlocked:true});account={...account,balance:remote.balance};}
function restoreLatest(){
 current=null;gambleResult=null;
 const saved=remote.round?.result;if(saved){verifyM40Receipt(saved,model,saved.bet);current=saved;host.selectBet(saved.bet);}
 if(remote.round?.lastGamble){const accepted=remote.round.lastGamble;if(!current)throw Error('The gamble parent is unavailable.');validateGamble(accepted,model,{roundId:current.roundId,choice:accepted.choice,expectedAttempt:accepted.attempt,expectedStake:accepted.stake,parentWin:current.finalWin});gambleResult=accepted;}
 offered=canGamble();
}
async function readOwnHistory(){
 await sameAccount();const response=await api.history();await sameAccount();
 if(!Array.isArray(response.items))throw Error('History is temporarily unavailable.');
 return response.items.flatMap(row=>{const raw=row?.result_json??row,result=typeof raw==='string'?JSON.parse(raw):raw;if(result?.gameId!==model.id)return [];verifyM40Receipt(result,model,result.bet);return [{result_json:result,created_at:row.created_at??row.createdAt}];});
}
async function load(){
 if(connected||closed)return;try{account=await api.session();await host.connect();connected=true;remote=await api.state(model.id,{allowBlocked:true});account={...account,balance:remote.balance};
  restoreLatest();display('Load');mountM40NativeMenu({model,slot,readHistory:readOwnHistory,exit:()=>{if(busy||api.pending()||api.pending(api.actionKey))fail(Error('Confirm the saved action before leaving.'));else leaveGame();}});
  // Loading cannot create a new financial round, even if an earlier request
  // was interrupted before reaching the server. Recovery needs an explicit tap.
  if(api.pending()||api.pending(api.actionKey))fail(Error('A saved action needs confirmation.'));
 }catch(error){fail(error);}
}
async function recover(){
 if(!connected||busy||!visible())return false;const saved=api.pending(api.actionKey);
 if(saved){return postEvent('', 'Double');}
 if(!api.pending()){
  busy=true;PostEventAllow=false;
  try{
   await refresh();
   // The financial SPIN may already be confirmed and its journal cleared
   // before a later state read fails. Finish that exact accepted presentation
   // without resubmitting it or replacing its stake with newer account history.
   if(host.snapshot().phase==='PRESENTING'&&current&&slot.box.spinning)display('Start');
   else{finishPresentation();restoreLatest();display('Load');}
   return true;
  }catch(error){fail(error);return false;}finally{busy=false;PostEventAllow=true;}
 }
 return postEvent('',host.snapshot().phase==='RECOVERY_REQUIRED'?'Start':'Finish');
}
async function postEvent(eventId,option){
 if(closed||busy||!visible())return false;
 if(!['Start','FinishAndStart','Finish','Double'].includes(option))return false;
 busy=true;PostEventAllow=false;
 try{
  await sameAccount();finishPresentation();
  const savedGamble=api.pending(api.actionKey);
  if(savedGamble&&option!=='Double')throw Error('Confirm the saved gamble before starting another round.');
  if(option==='Start'||option==='FinishAndStart'){
   if(api.pending()&&host.snapshot().phase!=='RECOVERY_REQUIRED')throw Error('Confirm the saved round first.');
   const bet=(Math.round(slot.info.totalBet*100)/100).toFixed(2);
   if(host.snapshot().phase==='READY'&&!host.selectBet(bet))throw Error('The selected bet is unavailable.');
   slot.buttons.loadButtons(true);if(!slot.box.spinning)slot.box.beforeLoadBoxes();
   const result=await(host.snapshot().phase==='RECOVERY_REQUIRED'?host.recover():host.spin());
   current=result;gambleResult=null;offered=Number(result.finalWin)>0;await refresh();display(option);return true;
  }
  if(option==='Double'){
   const parent=savedGamble&&savedGamble.roundId!==current?.roundId?await api.round(savedGamble.roundId):current;
   if(!parent)throw Error('The winning round is unavailable.');verifyM40Receipt(parent,model,parent.bet);
   const choice=savedGamble?.choice??String(slot.double.redBlack.color).toUpperCase();
   const eligibility=remote?.round?.gamble;
   if(!savedGamble&&!canGamble())throw Error('Gamble is unavailable for this round.');
   const expected={expectedAttempt:savedGamble?.expectedAttempt??eligibility.expectedAttempt,expectedStake:savedGamble?.expectedStake??eligibility.expectedStake};
   const result=await api.gamble(parent,choice,expected);
   validateGamble(result,model,{roundId:parent.roundId,choice,...expected,parentWin:parent.finalWin});
   api.completeAction();await refresh();
   if(remote.round?.result?.roundId!==parent.roundId){restoreLatest();display('Load');}
   else{current=parent;gambleResult=result;offered=result.won;display(option);}return true;
  }
  // The full win was already credited atomically by the server. TAKE changes
  // presentation only; it must never issue another credit or settlement.
  offered=false;await refresh();display('Finish',{pendingWin:false});return true;
 }catch(error){
  if(option==='Double'&&api.pending(api.actionKey)&&definitelyRejected(error)){
   api.completeAction();try{await refresh();restoreLatest();display('Load');}catch{}
  }
  fail(error);return false;
 }finally{busy=false;PostEventAllow=true;}
}
async function customEvent(option){if(option!=='update.balance'||busy||!connected)return;try{await refresh();display('update.balance');}catch(error){fail(error);}}
function pause(){slot?.autoPlay?.stop();slot?.buttons?.spinUp();if(slot?.canvas){slot.canvas.stopAllSound?.();}}
document.addEventListener('visibilitychange',()=>{if(!visible())pause();});window.addEventListener('blur',pause);
window.addEventListener('pagehide',()=>{pause();closed=true;host.close();});
for(const[id,enabled]of [['m40-sound-yes',true],['m40-sound-no',false]])document.getElementById(id).addEventListener('click',()=>mobileSound(enabled));
window.m40ResolveNative(Object.freeze({load,postEvent,customEvent,fail}));
