// Keep the existing private callback handler, authorization and transaction
// journal. A signed balance callback needs a committed snapshot, not an
// exclusive lock on the shared house wallet. Money movements retain that lock.
import pg from 'pg';
import {auditProviderReceipts} from './provider-audit.mjs';
import {AsyncLocalStorage} from 'node:async_hooks';
import {readBody,verifySignature,validateMessage} from './contract.mjs';
import {createHash} from 'node:crypto';
import {performance} from 'node:perf_hooks';
import {BalanceQueueError} from './fair-balance-queue.mjs';
import {WALLET_LOCK_SQL,acquireWalletRows,createHouseTurns} from './wallet-lock-admission.mjs';
const scope=new AsyncLocalStorage(),patched=Symbol.for('superwin.csa.balance-snapshot.v1');
const lockSql=WALLET_LOCK_SQL;
const singleBalanceSql='SELECT balance FROM sw_rebuild.wallets WHERE id=$1 FOR SHARE';
// Keep room for the original commit and gateway response inside eight seconds.
// The old five-second admission budget could reject a correctly queued callback
// before the provider deadline even when its wallet rows were already available.
const callbackBeforeMoneyBudgetMs=6500,activeWalletLockWaitMs=3500;
const maxSharedMovements=4096;
const deliveryHeaders=new Set(['content-length','x-csa-timestamp','x-csa-signature','cf-ray','x-railway-request-id','traceparent','tracestate']);
// JSON.parse resolves duplicate keys to the last value and rounds numbers to
// doubles. Check the literal top-level amount and keys before any admission.
// This runs only on valid JSON. Nested metadata and quoted text are opaque.
function unambiguousMovement(text,payload){
 if(!payload||typeof payload!=='object'||Array.isArray(payload))return false;
 let depth=0;
 const fields=new Set();
 for(let i=0;i<text.length;i++){
  const c=text[i];
  if(c==='{'||c==='['){depth++;continue;}
  if(c==='}'||c===']'){depth--;continue;}
  if(c!=='"')continue;
  const start=i++;
  while(i<text.length&&text[i]!=='"'){if(text[i]==='\\')i++;i++;}
  if(depth!==1)continue;
  let j=i+1;
  while(j<text.length&&/\s/.test(text[j]))j++;
  if(text[j]!==':')continue;
  const key=JSON.parse(text.slice(start,i+1));
  if(fields.has(key))return false;
  fields.add(key);
  if(key!=='amount')continue;
  const literal=/^\s*(-?)(\d+)(?:\.(\d+))?(?:[Ee]([+-]?\d+))?\s*[,}]/.exec(text.slice(j+1));
  if(!literal||!Number.isSafeInteger(payload.amount)||payload.amount<0)return false;
  const digits=(literal[2]+(literal[3]||'')).replace(/^0+/,'');
  if(!digits)continue;
  const significant=digits.replace(/0+$/,'');
  const power=Number(literal[4]||0)-(literal[3]?.length||0)+digits.length-significant.length;
  if(literal[1]||power<0||power>15||significant+'0'.repeat(power)!==String(payload.amount))return false;
 }
 return true;
}
function movementIdentity(request,payload){
 // Proof is verified independently for every delivery. A provider retry may
 // have a new delivery timestamp or JSON key order. Keep every other payload
 // field (including unknown metadata) and all non-delivery headers in the key.
 // Only the key is normalized; forward the original signed bytes unchanged.
 const context=[request.url,[...request.headers].filter(([key])=>!deliveryHeaders.has(key))];
 const identity=Object.fromEntries(Object.keys(payload).filter(key=>key!=='timestamp').sort().map(key=>[key,payload[key]]));
 return createHash('sha256').update(JSON.stringify(context)).update('\0').update(JSON.stringify(identity)).digest('hex');
}
async function captureResponse(response){
 return{body:response.body?new Uint8Array(await response.arrayBuffer()):null,status:response.status,statusText:response.statusText,headers:response.headers};
}
function installDriverAdapter(){
 if(pg.Client.prototype[patched])return;
 const query=pg.Client.prototype.query,connect=pg.Pool.prototype.connect;
 let observed=false,movementObserved=false;
 const note=()=>{if(!observed){observed=true;try{console.info(JSON.stringify({event:'csa_balance_snapshot_observed',originalCallbackRetained:true,financialLockChanged:false}));}catch{}}};
 pg.Client.prototype.query=function(statement,...args){
  const current=scope.getStore();
  if(current?.readOnly===false&&current.walletLockAdmission&&(statement===lockSql||statement?.text===lockSql)){
   const callback=typeof args.at(-1)==='function'?args.pop():null;
   const operation=acquireWalletRows(this,query,statement,args,{
    turn:current.turn,waitMs:current.walletLockWaitMs,deadlineAt:current.walletLockDeadline,onContention:current.onWalletContention,
   });
   if(callback){void operation.then(result=>callback(null,result),error=>callback(error));return;}
   return operation;
  }
  if(current?.readOnly===true){
   const text=typeof statement==='string'?statement:statement?.text;
   const snapshot=text===lockSql?lockSql.slice(0,-' FOR UPDATE'.length)
    :text===singleBalanceSql?singleBalanceSql.slice(0,-' FOR SHARE'.length):null;
   if(snapshot){
    if(typeof statement==='string')statement=snapshot;
    else{statement={...statement,text:snapshot};delete statement.name;}
    note();
   }
  }
  return query.call(this,statement,...args);
 };
 pg.Pool.prototype.connect=function(...args){
  const current=scope.getStore();
  if(current&&this!==current.pool&&this.options.connectionString===current.connectionString){
   if(current.readOnly===false&&!movementObserved){movementObserved=true;try{console.info(JSON.stringify({event:'csa_movement_pool_isolation_observed',originalCallbackRetained:true,financialLockChanged:false}));}catch{}}
   return connect.apply(current.pool,args);
  }
  return connect.apply(this,args);
 };
 Object.defineProperty(pg.Client.prototype,patched,{value:true});
}
export function withWalletConnectionPool(pool,connectionString,operation){
 installDriverAdapter();
 return scope.run({pool,connectionString},operation);
}
export function withBalanceSnapshots(previous,{pool,env=process.env,now=Date.now,diagnose,queue,movementPool,movementQueue,walletLockAdmission=false,onWalletContention,observeTiming,resolveAffinity,retiredPool,retiredQueue,onRetired,onMovementJoined}={}){
 if(!previous?.fetch||!pool?.connect||!env.DATABASE_URL)throw Error('BALANCE_SNAPSHOT_CONFIGURATION');
 if(Boolean(movementPool)!==Boolean(movementQueue)||movementPool&&(typeof movementPool.connect!=='function'||typeof movementQueue.run!=='function'))throw Error('MOVEMENT_ISOLATION_CONFIGURATION');
 if(typeof walletLockAdmission!=='boolean'||walletLockAdmission&&!movementPool)throw Error('WALLET_LOCK_ADMISSION_CONFIGURATION');
 if(Boolean(retiredPool)!==Boolean(retiredQueue)||retiredPool&&(!resolveAffinity||typeof retiredPool.connect!=='function'||typeof retiredQueue.run!=='function'))throw Error('RETIRED_PLAY_ADMISSION_CONFIGURATION');
 installDriverAdapter();
 // The host also loads the independent payment controls. Leave its startup
 // file untouched and perform this bounded check on a separate connection.
 if(env===process.env&&env.CSA_KEY_ID&&walletLockAdmission){
  const createPool=()=>new pg.Pool({connectionString:env.DATABASE_URL,max:1,connectionTimeoutMillis:1500,idleTimeoutMillis:1000});
  setTimeout(()=>void auditProviderReceipts(createPool,env.CSA_KEY_ID),20000).unref();
 }
 const ticket=createHouseTurns();
 const coalesced=new Map(),inFlightMovements=new Map();let nextMovementRejectionLog=0;
 return {...previous,async fetch(request,...context){
  if(new URL(request.url).pathname!=='/api/csa/wallet')return previous.fetch(request,...context);
  const refuse=()=>Response.json({status:'ERROR'},{headers:{'cache-control':'private, no-store'}});
  if(request.method!=='POST'||!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type')||''))return refuse();
  const started=performance.now();
  let message,balanceKey,movementKey,forwarded=request;
  try{
   // Node's Request.clone() tees the stream through a MessageChannel. Under a
   // large burst that copy starves socket/PG events. Read once and forward the
   // exact signed bytes; never parse and re-encode the provider's payload.
   const raw=await readBody(request);
   forwarded=new Request(request,{body:new Uint8Array(raw)});
   if(!verifySignature(request.headers,raw,{keyId:env.CSA_KEY_ID,secret:env.CSA_SECRET,now}))return refuse();
   const text=new TextDecoder('utf-8',{fatal:true}).decode(raw);
   const payload=JSON.parse(text);
   if(!unambiguousMovement(text,payload))return refuse();
   message=validateMessage(payload);
   if(message.type==='balance')balanceKey=message.player_id+'\0'+createHash('sha256').update(raw).digest('hex');
   else if(movementQueue&&context.length===0)movementKey=movementIdentity(request,payload);
  }catch{return refuse();}
  const execute=async()=>{
   const affinity=await resolveAffinity?.(message.player_id);
   const lane=affinity?.key||message.player_id;
   if(affinity?.ended){
    try{onRetired?.(message.type);}catch{}
    // A definitively ended provider grant cannot read this wallet again.
    // The refusal remains the original provider wire response.
    if(message.type==='balance')return Response.json({status:'ERROR'},{headers:{'cache-control':'private, no-store'}});
   }
   if(message.type!=='balance'){
    if(movementQueue&&['debit','credit'].includes(message.type)){
     try{
      // Admission is per verified Player. Each admitted operation executes
      // the original handler, complete locks and transaction exactly once.
      const useRetired=affinity?.ended&&retiredQueue;
      const admission=useRetired?retiredQueue:movementQueue,selectedPool=useRetired?retiredPool:movementPool;
      const response=await admission.run(lane,async()=>{
       const turn=walletLockAdmission?ticket():null;
       try{return await scope.run({turn,
       pool:selectedPool,connectionString:env.DATABASE_URL,readOnly:false,walletLockAdmission,onWalletContention,
       // Queueing, identity resolution and lock acquisition share a deadline.
       // The original transaction and receipt are never replayed here.
       walletLockDeadline:started+callbackBeforeMoneyBudgetMs,
       walletLockWaitMs:useRetired?undefined:activeWalletLockWaitMs,
       },()=>previous.fetch(forwarded,...context));}
       finally{turn?.leave();}
      });
      if(diagnose)void diagnose(response,message).catch(()=>{});
      return response;
     }catch(error){if(!(error instanceof BalanceQueueError))throw error;
      const at=now();if(at>=nextMovementRejectionLog){nextMovementRejectionLog=at+60000;try{console.warn(JSON.stringify({event:'csa_movement_admission_rejected',code:error.code,financialWorkStarted:false}));}catch{}}
      return Response.json({status:'ERROR'},{headers:{'cache-control':'private, no-store'}});
     }
    }
    return await previous.fetch(forwarded,...context);
   }
   const work=async()=>{
    const response=await scope.run({pool,connectionString:env.DATABASE_URL,readOnly:true},()=>previous.fetch(forwarded,...context));
    if(diagnose)void diagnose(response,message).catch(()=>{});
    return response;
   };
   if(!queue)return await work();
   let pending=coalesced.get(balanceKey);
   if(!pending){
    pending=queue.run(lane,async()=>{
     // Only waiting requests can share a read. A request arriving after a
     // committed movement must not join a snapshot that has already started.
     coalesced.delete(balanceKey);
     return captureResponse(await work());
    });coalesced.set(balanceKey,pending);
    void pending.finally(()=>{if(coalesced.get(balanceKey)===pending)coalesced.delete(balanceKey);}).catch(()=>{});
   }
   try{const result=await pending;return new Response(result.body,{status:result.status,statusText:result.statusText,headers:result.headers});}
   catch(error){if(!(error instanceof BalanceQueueError))throw error;
    return Response.json({status:'ERROR'},{headers:{'cache-control':'private, no-store'}});
   }
  };
  try{
   if(!movementKey)return await execute();
   const existing=inFlightMovements.get(movementKey);
   if(existing){
    try{onMovementJoined?.();}catch{}
    const reply=await existing;
    return new Response(reply.body,reply);
   }
   if(inFlightMovements.size>=maxSharedMovements)return await execute();
   const pending=execute().then(captureResponse);
   inFlightMovements.set(movementKey,pending);
   try{
    const reply=await pending;
    return new Response(reply.body,reply);
   }finally{
    // Only unresolved operations share a receipt. A later retry reaches the
    // durable journal and reads the authoritative balance again.
    inFlightMovements.delete(movementKey);
   }
  }finally{
   try {observeTiming?.(message.rollback?'rollback':message.type,performance.now()-started);} catch {}
  }
 }};
}
