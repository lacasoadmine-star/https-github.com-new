// Acquire the same sorted wallet row locks as the original handler, without
// holding the shared house row while waiting for a busy Player wallet.
// Only lock acquisition repeats; the original monetary transaction runs once.
import {performance} from 'node:perf_hooks';
import {setTimeout as pause} from 'node:timers/promises';
export const WALLET_LOCK_SQL='SELECT id,balance FROM sw_rebuild.wallets WHERE id=ANY($1::text[]) ORDER BY id FOR UPDATE';
const savepoint='sw_csa_wallet_admission_v1';
let nextLog=0;
const observed=()=>{const at=Date.now();if(at<nextLog)return;nextLog=at+60000;try{console.info(JSON.stringify({event:'csa_wallet_partial_lock_released',originalTransactionRetained:true,completeWalletRowLocksRequired:true,financialWorkStarted:false}));}catch{}};
export async function acquireWalletRows(client,nativeQuery,statement,args,{turn,waitMs=1500,deadlineAt=Infinity,onContention=observed,now=()=>performance.now(),sleep=ms=>pause(ms)}={}){
 const values=Array.isArray(args[0])?args[0]:typeof statement==='object'?statement.values:undefined;
 const ids=values?.[0];
 if(!Array.isArray(ids)||ids.length<1||ids.length>2||ids.some(id=>typeof id!=='string'||!id))return nativeQuery.call(client,statement,...args);
 const required=new Set(ids).size,deadline=Math.min(now()+waitMs,deadlineAt);
 const timedOut=()=>Object.assign(Error('WALLET_LOCK_WAIT_TIMEOUT'),{code:'55P03'});
 const locked=typeof statement==='string'?WALLET_LOCK_SQL+' SKIP LOCKED':{...statement,text:WALLET_LOCK_SQL+' SKIP LOCKED'};
 if(typeof locked==='object')delete locked.name;
 const query=(text,params)=>nativeQuery.call(client,text,params);
 await query('SAVEPOINT '+savepoint);
 // A callback can spend its waiting budget in admission while these rows are
 // free. Always make one nonblocking attempt; only actual lock contention may
 // exhaust the budget. This never replays a transfer or journal statement.
 let existsChecked=false,noted=false,retryDelay=8,firstAttempt=true;
 while(firstAttempt||now()<deadline){
  firstAttempt=false;
  if(turn&&ids.includes('house'))await turn.enter(deadline-now());
  let result;
  try{result=await nativeQuery.call(client,locked,...args);}
  catch(error){await query('ROLLBACK TO SAVEPOINT '+savepoint);await query('RELEASE SAVEPOINT '+savepoint);throw error;}
  if(result.rowCount===required){await query('RELEASE SAVEPOINT '+savepoint);return result;}
  // PostgreSQL releases every row acquired after this savepoint. Waiting below
  // can never retain a partial set containing the shared house wallet.
  await query('ROLLBACK TO SAVEPOINT '+savepoint);
  turn?.leave();
  if(!existsChecked){
   const existing=await query('SELECT count(*)::int AS count FROM sw_rebuild.wallets WHERE id=ANY($1::text[])',[ids]);
   if(Number(existing.rows[0].count)!==required){await query('RELEASE SAVEPOINT '+savepoint);return result;}
   existsChecked=true;
  }
  if(!noted){noted=true;try{onContention();}catch{}}
  const remaining=deadline-now();
  if(remaining<=0)break;
  await sleep(Math.min(retryDelay,remaining));
  retryDelay=Math.min(24,retryDelay+4);
 }
 await query('RELEASE SAVEPOINT '+savepoint);
 throw timedOut();
}

// A short FIFO hint for callbacks in this process that all need the same
// house row. Database locks remain authoritative across processes. A stalled
// holder cannot block admission indefinitely. Release before a retry sleeps.
export function createHouseTurns(){
 let held=false;
 const waiting=new Set();
 function release(){
  const next=waiting.values().next().value;
  if(next){waiting.delete(next);next();}
  else held=false;
 }
 return function ticket(){
  let owns=false;
  return {
   async enter(remaining){
    if(owns||remaining<=0)return;
    if(!held){held=true;owns=true;return;}
    await new Promise(resolve=>{
     const grant=()=>{clearTimeout(timer);owns=true;resolve();};
     const timer=setTimeout(()=>{waiting.delete(grant);resolve();},Math.min(150,remaining));
     waiting.add(grant);
    });
   },
   leave(){if(owns){owns=false;release();}}
  };
 };
}
