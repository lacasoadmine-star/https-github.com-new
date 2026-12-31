// Acquire the same sorted wallet row locks as the original handler, without
// holding the shared house row while waiting for a busy Player wallet.
// Only lock acquisition repeats; the original monetary transaction runs once.
import {performance} from 'node:perf_hooks';
import {setTimeout as pause} from 'node:timers/promises';
export const WALLET_LOCK_SQL='SELECT id,balance FROM sw_rebuild.wallets WHERE id=ANY($1::text[]) ORDER BY id FOR UPDATE';
const savepoint='sw_csa_wallet_admission_v1';
let nextLog=0;
const observed=()=>{const at=Date.now();if(at<nextLog)return;nextLog=at+60000;try{console.info(JSON.stringify({event:'csa_wallet_partial_lock_released',originalTransactionRetained:true,completeWalletRowLocksRequired:true,financialWorkStarted:false}));}catch{}};
// Local hints only. A release wakes one eligible waiter in arrival order.
// The database always rechecks BOTH rows. Other replicas and transfers that
// do not use this adapter still make progress through the fallback timer.
export function createWalletWakeups(){
 const waiting=new Set(),owners=new Map();
 return {
  busy(ids){return ids.filter(id=>owners.has(id));},
  acquired(ids){for(const id of ids)owners.set(id,ids);},
  wait(missing,ms,required=missing){
   return new Promise(resolve=>{
    const entry={missing,required,wake(){
     if(!waiting.delete(entry))return;
     clearTimeout(timer);
     resolve();
    }};
    const timer=setTimeout(entry.wake,ms);
    waiting.add(entry);
   });
  },
  released(ids){
   for(const id of ids)if(owners.get(id)===ids)owners.delete(id);
   for(const entry of waiting){
    // A waiter still blocked by another local row cannot use this turn.
    // Remember that other row so its release wakes the waiter as well.
    if(!entry.missing.some(id=>ids.includes(id)))continue;
    const busy=entry.required.filter(id=>owners.has(id));
    if(busy.length){entry.missing=busy;continue;}
    entry.wake();break;
   }
  },
 };
}

// Track a checkout only until pg returns or discards the client. This
// preserves the verified balance adapter and also covers rollback and errors.
const checkouts=new WeakMap();
export function observeWalletReleases(...pools){
 const wakeups=createWalletWakeups();
 for(const pool of pools){
  pool.on('acquire',client=>checkouts.set(client,{wakeups,ids:[]}));
  pool.on('release',(_err,client)=>{
   const state=checkouts.get(client);
   if(!state)return;
   checkouts.delete(client);
   for(const ids of state.ids)state.wakeups.released(ids);
  });
 }
}

export async function acquireWalletRows(client,nativeQuery,statement,args,{
 waitMs=1500,deadlineAt=Infinity,
 onContention=observed,now=()=>performance.now(),sleep=ms=>pause(ms)
}={}){
 const values=Array.isArray(args[0])?args[0]:typeof statement==='object'?statement.values:undefined;
 const ids=values?.[0];
 if(!Array.isArray(ids)||ids.length<1||ids.length>2||ids.some(id=>typeof id!=='string'||!id))return nativeQuery.call(client,statement,...args);
 // Credits (including late ones) and debits share the same release signals.
 // Never spin beyond the caller's budget or rely on a cancelled client.
 const checkout=checkouts.get(client);
 const wakeups=checkout?.wakeups;
 const required=new Set(ids).size,deadline=Math.min(now()+waitMs,deadlineAt);
 const timedOut=()=>Object.assign(Error('WALLET_LOCK_WAIT_TIMEOUT'),{code:'55P03'});
 const lockText=WALLET_LOCK_SQL+' SKIP LOCKED';
 const locked=typeof statement==='string'?lockText:{...statement,text:lockText};
 if(typeof locked==='object')delete locked.name;
 const probe=checkout&&typeof locked==='string'?{text:locked,name:'sw_csa_sorted_wallet_probe_v1'}:locked;
 const query=(text,params)=>nativeQuery.call(client,text,params);
 await query('SAVEPOINT '+savepoint);
 // A callback can spend its waiting budget in admission while these rows are
 // free. Always make one nonblocking attempt; only actual lock contention may
 // exhaust the budget. This never replays a transfer or journal statement.
 let existsChecked=false,noted=false,retryDelay=8,firstAttempt=true;
 while(firstAttempt||now()<deadline){
  firstAttempt=false;
  // Defer redundant probes when the same process is already acquiring
  // a conflicting row. A stale hint can cost at most one fallback interval.
  const hints=wakeups;
  if(hints){
   let busy=hints.busy(ids);
   while(busy.length&&now()<deadline){
    await hints.wait(busy,Math.max(1,Math.min(120,deadline-now())),ids);
    busy=hints.busy(ids);
   } // wake immediately on local release
  }
  const announced=hints&&!hints.busy(ids).length;
  if(announced)hints.acquired(ids);
  let result,complete=false;
  try{
   try{result=await nativeQuery.call(client,probe,...args);}
   catch(error){await query('ROLLBACK TO SAVEPOINT '+savepoint);await query('RELEASE SAVEPOINT '+savepoint);throw error;}
   if(result.rowCount===required){
    // The callback has one wallet acquisition per transaction. COMMIT or
    // ROLLBACK closes its savepoint, without another network round trip
    // while the shared row is held. Other callers release explicitly.
    if(!checkout)await query('RELEASE SAVEPOINT '+savepoint);
    if(checkout&&checkouts.get(client)===checkout){
     checkout.ids.push(ids);
     wakeups.acquired(ids);
    }else if(announced)hints.released(ids);
    complete=true;
    return result;
   }
   // Roll back every partial lock before another Player takes a turn.
   await query('ROLLBACK TO SAVEPOINT '+savepoint);
  }finally{
   if(announced&&!complete)hints.released(ids);
  }
  if(!existsChecked){
   const existing=await query('SELECT count(*)::int AS count FROM sw_rebuild.wallets WHERE id=ANY($1::text[])',[ids]);
   if(Number(existing.rows[0].count)!==required){await query('RELEASE SAVEPOINT '+savepoint);return result;}
   existsChecked=true;
  }
  if(!noted){noted=true;try{onContention();}catch{}}
  const remaining=deadline-now();
  if(remaining<=0)break;
  // Stagger contenders for the shared row. No lock is held during sleep.
  const stagger=wakeups?(client.processID||0)%Math.floor(retryDelay/2):0;
  const delay=Math.min(retryDelay-stagger,remaining);
  if(wakeups){
   const missing=ids.filter(id=>!result.rows.some(row=>row.id===id));
   await wakeups.wait(missing,delay,ids);
  }else await sleep(delay);
  retryDelay=Math.min(24,retryDelay+4);
 }
 await query('RELEASE SAVEPOINT '+savepoint);
 throw timedOut();
}

// Only the verified wallet callback adapter calls these probes. PostgreSQL
// never queues a waiter on a busy receipt key or player/account row.
// Recheck the mapping under both authorization locks before any write.
const receiptLock='SELECT pg_advisory_xact_lock(hashtextextended($1,0))';
const tryReceipt='SELECT pg_try_advisory_xact_lock(hashtextextended($1,0)) AS acquired';
const scopedSavepoint='sw_csa_player_probe';
export function admissionKind(sql){
 if(sql===receiptLock)return 'receipt';
 if(typeof sql==='string'&&sql.endsWith(' FOR SHARE OF p,u')&&sql.includes('FROM sw_csa.players p')&&
    sql.includes('JOIN sw_rebuild.users u ON u.id=p.user_id')&&sql.includes('p.account_id=$1 AND p.player_id=$2 AND p.currency=$3'))return 'player';
 return null;
}
export async function tryCallbackScope(client,nativeQuery,kind,sql,values,deadline,prepare){
 const scope=checkouts.get(client);
 const query=(text,args)=>nativeQuery.call(client,args?prepare(text):text,args);
 const player=kind==='player';
 if(player)await query('SAVEPOINT '+scopedSavepoint);
 let delay=7,confirmed=false;
 for(;;){
  if(scope&&scope!==checkouts.get(client))throw Error('CALLBACK_CHECKOUT_ENDED');
  const result=await query(player?sql+' SKIP LOCKED':tryReceipt,values);
  if(player?result.rowCount>0:result.rows[0]?.acquired===true)return result;
  if(player){
   // No partial authorization locks survive this failed probe. A missing
   // account remains a refusal and is never created or guessed here.
   await query('ROLLBACK TO SAVEPOINT '+scopedSavepoint);
   if(!confirmed){
    const visible=await query(sql.slice(0,-' FOR SHARE OF p,u'.length),values);
    if(!visible.rowCount)return result;
    confirmed=true;
   }
  }
  const left=deadline-performance.now();
  if(left<=0)throw Object.assign(Error('CALLBACK_SCOPE_BUSY'),{code:'55P03'});
  await pause(Math.min(left,delay+Math.floor(Math.random()*8)));
  delay=Math.min(45,delay+6);
 }
}
