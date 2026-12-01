export const M40_AUTO_COUNTS=Object.freeze([25,50,100,500,1000]);
const minor=value=>{if(typeof value!=='string'||!/^(0|[1-9]\d*)\.\d{2}$/.test(value))throw Error('M40_AUTO_ACCOUNT_AMOUNT');return BigInt(value.replace('.',''));};
const limit=value=>{if(value==null)return null;if(typeof value!=='string'||!/^[1-9]\d*$/.test(value))throw Error('M40_AUTO_LIMIT');return BigInt(value);};

// The native AUTO panel schedules ordinary authenticated rounds. It owns no
// RNG or money movement, and advances only after the verified round is shown.
export function createM40Autoplay({rounds,readAccount,document,onState=()=>{},schedule=queueMicrotask}){
 let active=false,closed=false,driving=false,waiting=false,generation=0,remaining=0;
 let stake='',owner='',opening=0n,lastId='',winLimit=null,lossLimit=null,gainLimit=null,reason='';
 const snapshot=()=>Object.freeze({active,remaining,stake,reason,waiting});
 const emit=()=>onState(snapshot());
 function stop(why='user'){if(!active)return false;active=false;generation++;reason=why;emit();return true;}
 const visible=()=>document.visibilityState!=='hidden'&&document.hasFocus?.()!==false;
 async function drive(){
  if(closed||!active||driving||waiting)return;
  if(!visible()){stop('page-hidden');return;}
  const state=rounds.snapshot();if(state.phase!=='READY'||state.confirming)return;
  if(state.bet!==stake){stop('stake-changed');return;}
  const current=generation;driving=true;
  try{
   const account=await readAccount();
   if(closed||!active||generation!==current)return;
   if(!visible()){stop('page-hidden');return;}
   if(account.authenticated!==true||account.currency!=='ETB'||account.sessionId!==owner){stop('account-changed');return;}
   if(minor(account.balance)<minor(stake)){stop('insufficient-funds');return;}
   waiting=true;emit();
   if(!await rounds.spin()) {waiting=false;stop('round-not-confirmed');}
  }catch{waiting=false;stop('connection-change');}
  finally{driving=false;if(active&&!waiting&&rounds.snapshot().phase==='READY')schedule(()=>void drive());}
 }
 async function start({count=100,winLimitMinor=null,lossLimitMinor=null,gainLimitMinor=null}={}){
  if(closed||active||!visible()||!M40_AUTO_COUNTS.includes(count))throw Error('M40_AUTO_START_UNAVAILABLE');
  const state=rounds.snapshot();if(state.phase!=='READY'||state.confirming||state.pending)throw Error('M40_AUTO_ROUND_NOT_READY');
  const limits=[winLimitMinor,lossLimitMinor,gainLimitMinor].map(limit),current=++generation;
  const account=await readAccount();
  if(closed||generation!==current||!visible())return false;
  const latest=rounds.snapshot();
  if(latest.phase!=='READY'||latest.confirming||latest.pending||latest.bet!==state.bet)throw Error('M40_AUTO_STATE_CHANGED');
  if(account.authenticated!==true||account.currency!=='ETB'||typeof account.sessionId!=='string'||!account.sessionId)throw Error('M40_AUTO_SIGN_IN_REQUIRED');
  stake=state.bet;minor(stake);opening=minor(account.balance);owner=account.sessionId;
  if(opening<minor(stake))throw Error('M40_AUTO_INSUFFICIENT_FUNDS');
  [winLimit,lossLimit,gainLimit]=limits;remaining=count;lastId=latest.lastRound?.roundId??'';
  reason='';waiting=false;active=true;emit();schedule(()=>void drive());return true;
 }
 function observe(state){
  if(closed||!active)return;
  if(!visible()){stop('page-hidden');return;}
  if(['SIGNED_OUT','RECOVERY_REQUIRED','CLOSED'].includes(state.phase)){stop('connection-change');return;}
  if(state.phase!=='READY'||state.confirming)return;
  const round=state.lastRound;
  if(waiting&&round&&round.roundId!==lastId){
   if(round.bet!==stake||round.currency!=='ETB'||!round.walletReceipt){stop('receipt-changed');return;}
   try{
    const balance=minor(round.walletReceipt.balanceAfter),win=minor(round.finalWin);
    lastId=round.roundId;waiting=false;remaining--;
    if(remaining===0)stop('count-complete');
    else if(winLimit!==null&&win>=winLimit)stop('win-limit');
    else if(lossLimit!==null&&opening-balance>=lossLimit)stop('loss-limit');
    else if(gainLimit!==null&&balance-opening>=gainLimit)stop('gain-limit');
    else emit();
   }catch{stop('receipt-changed');return;}
  }
  if(active&&!waiting)schedule(()=>void drive());
 }
 const hide=()=>{if(!visible())stop('page-hidden');};
 document.addEventListener('visibilitychange',hide);
 const win=document.defaultView,blur=()=>stop('page-blurred');win?.addEventListener('blur',blur);
 return Object.freeze({start,stop,observe,snapshot,close(){if(closed)return;stop('closed');closed=true;generation++;document.removeEventListener('visibilitychange',hide);win?.removeEventListener('blur',blur);}});
}
