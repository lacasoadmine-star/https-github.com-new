import {createPr25MachineHost} from '../host.mjs';
import {WalletAdapter} from '../../public/wallet.mjs';
import {verifyM40Model,verifyM40Receipt} from './receipt.mjs';
const amount=v=>{if(typeof v!=='string'||!/^(0|[1-9]\d*)\.\d{2}$/.test(v))throw Error('M40_ACCOUNT_AMOUNT');return BigInt(v.replace('.',''));};
const money=n=>{if(n<0n)throw Error('M40_NEGATIVE_DISPLAY');return String(n/100n)+'.'+String(n%100n).padStart(2,'0');};
export function createM40NativeRoundController({model,retainedModels=[],view,onState=()=>{},onError=()=>{},api=new WalletAdapter()}){
 verifyM40Model(model);
 const host=createPr25MachineHost({machineId:'ssg72_multi_hot_40_v1',model,retainedModels,verifyReceipt:verifyM40Receipt,api});
 return createM40RoundControls({host,view,onState,onError,readSession:async()=>{const account=await api.session();if(account.authenticated!==true||account.currency!=='ETB'||account.sessionId!==api.sessionId)throw Error('M40_ACCOUNT_CHANGED');return account;}});
}
// This layer coordinates controls and animation around the original PR25
// authoritative host; it cannot choose outcomes or debit/credit an account.
export function createM40RoundControls({host,view,readSession,onState=()=>{},onError=()=>{}}){
 let closed=false,confirming=false,generation=0,lastReceipt=null;
 const emit=()=>{if(!closed)onState({...host.snapshot(),confirming});};
 async function connect(){const run=++generation;const state=await host.connect();if(closed||run!==generation)return false;const account=await readSession();if(closed||run!==generation)return false;amount(account.balance);view.setAccount({balance:account.balance,bet:state.bet});emit();return true;}
 function selectBet(bet){if(closed||confirming||!host.selectBet(bet))return false;view.setAccount({bet});emit();return true;}
 async function spin(){return dispatch(false);}
 async function retry(){return dispatch(true);}
 async function dispatch(explicitRetry){
  if(closed)return false;
  if(confirming||host.snapshot().phase==='PRESENTING'){if(!confirming&&view.phase==='IDLE'&&lastReceipt)view.present(lastReceipt);else view.accelerate();return false;}
  const phase=host.snapshot().phase;if(!(explicitRetry?['RECOVERY_REQUIRED','WAITING_FOR_OTHER_GAME']:['READY','RECOVERY_REQUIRED']).includes(phase))return false;
  const run=generation;confirming=true;
  try{view.beginSpin();emit();
   const receipt=await (phase==='READY'?host.spin():host.recover());if(closed||run!==generation)return false;
   lastReceipt=receipt;const wallet=receipt.walletReceipt;
   const charged=amount(wallet.balanceBefore)-amount(wallet.chargedStake);view.setAccount({balance:money(charged),bet:receipt.bet});view.present(receipt);return true;
  }catch(error){if(!closed&&run===generation){view.cancelRequest();onError(error,{recoverable:['RECOVERY_REQUIRED','WAITING_FOR_OTHER_GAME'].includes(host.snapshot().phase),blockedByOtherGame:host.snapshot().phase==='WAITING_FOR_OTHER_GAME',message:error.userMessage||error.message});}return false;}
  finally{if(!closed&&run===generation){confirming=false;emit();}}
 }
 function presented(roundId){if(closed||lastReceipt?.roundId!==roundId||!host.finishPresentation(roundId))return false;view.setAccount({balance:lastReceipt.walletReceipt.balanceAfter,win:lastReceipt.finalWin});emit();return true;}
 function close(){if(closed)return;closed=true;generation++;host.close();view.close();}
 return Object.freeze({connect,spin,retry,selectBet,presented,close,snapshot:()=>host.snapshot()});
}
