import {officialMovement} from './official-contract.mjs';
// Keep the existing private callback handler, authorization and transaction
// journal. A signed balance callback needs a committed snapshot, not an
// exclusive lock on the shared house wallet. Money movements retain that lock.
import {verifyDeclaredScope} from './callback-scope.mjs';
import {postedDebits} from './posted-debit.mjs';
import pg from 'pg';
import {AsyncLocalStorage} from 'node:async_hooks';
import {readBody,verifySignature,validateMessage} from './contract.mjs';
import {createHash,createHmac} from 'node:crypto';
import {WALLET_WAIT_MS} from './wallet-window.mjs';
import {performance} from 'node:perf_hooks';
import {BalanceQueueError} from './fair-balance-queue.mjs';
import {WALLET_LOCK_SQL,acquireWalletRows,admissionKind,tryCallbackScope} from './wallet-lock-admission.mjs';
const scope=new AsyncLocalStorage(),patched=Symbol.for('superwin.csa.balance-snapshot.v1');
const lockSql=WALLET_LOCK_SQL;
const singleBalanceSql='SELECT balance FROM sw_rebuild.wallets WHERE id=$1 FOR SHARE';
// Play lifecycle updates only state and expiry. Keep competing writers,
// deletes and key changes serialized, but let the receipt FK check the key.
// The posting trigger may already hold KEY SHARE and need the login row.
const playGrantLock='SELECT * FROM sw_csa.play_sessions WHERE id=$1 AND account_id=$2 AND user_id=$3 AND auth_hash=$4 FOR UPDATE';
const playStateLock=playGrantLock.slice(0,-'FOR UPDATE'.length)+'FOR NO KEY UPDATE';
// Queue time is separate from time holding a PostgreSQL checkout.
const activeWalletLockWaitMs=5000;
const maxSharedMovements=4096;
// Balance and money callbacks use independent connections. A balance requested
// during a payout must first give that Player's earlier credits time to commit.
// Each queue is FIFO per lane. Only its last accepted job is needed, including
// when an old grant settles while the same Player is in a new game.
function pendingCredits(){
 const tails=new Map();
 return {
  track(lane,queue,job){
   let byQueue=tails.get(lane);
   if(!byQueue){byQueue=new Map();tails.set(lane,byQueue);}
   byQueue.set(queue,job);
   const clear=()=>{
    if(byQueue.get(queue)!==job)return;
    byQueue.delete(queue);
    if(!byQueue.size)tails.delete(lane);
   };
   job.then(clear,clear);
  },
  async wait(lane){
   const jobs=tails.get(lane);
   if(jobs)await Promise.allSettled(jobs.values());
  },
 };
}
const deliveryHeaders=new Set(['x-csa-timestamp','x-csa-signature','cf-ray','x-railway-request-id','traceparent','tracestate']);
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
function acknowledged(reply){
 try{
  const result=JSON.parse(new TextDecoder().decode(reply.body));
  return reply.status===200&&result.status==='OK'&&Number.isSafeInteger(result.balance)&&result.balance>=0;
 }catch{return false;}
}
// Reuse PostgreSQL's plans on each callback connection. Keep only bounded
// parameterized statement text here. Values, results and authorizations
// always come from the original transaction on this checkout.
const plans=new Map();
function prepared(text){
 let name=plans.get(text);
 if(!name){
  if(plans.size>=32||text.length>8192)return text;
  name='sw_csa_'+createHash('sha256').update(text).digest('hex').slice(0,48);
  plans.set(text,name);
 }
 return {text,name};
}
function installDriverAdapter(){
 if(pg.Client.prototype[patched])return;
 const query=pg.Client.prototype.query,connect=pg.Pool.prototype.connect;
 let observed=false,movementObserved=false;
 const note=()=>{if(!observed){observed=true;try{console.info(JSON.stringify({event:'csa_balance_snapshot_observed',originalCallbackRetained:true,financialLockChanged:false}));}catch{}}};
 pg.Client.prototype.query=function(statement,...args){
  const current=scope.getStore();
  const sql=typeof statement==='string'?statement:statement?.text;
  if(current?.playLifecycle===true&&sql===playGrantLock){
   if(typeof statement==='string')statement=playStateLock;
   else {statement={...statement,text:playStateLock};delete statement.name;}
  }
  const kind=current?.readOnly!==undefined?admissionKind(sql):null;
  if(kind&&current?.readOnly===false&&current.walletLockAdmission&&Array.isArray(args[0])){
   const callback=typeof args.at(-1)==='function'?args.pop():null;
   const operation=tryCallbackScope(this,query,kind,sql,args[0],current.walletLockDeadline,prepared);
   if(callback){void operation.then(result=>callback(null,result),error=>callback(error));return;}
   return operation;
  }
  if(current?.readOnly===false&&current.walletLockAdmission&&(statement===lockSql||statement?.text===lockSql)){
   const callback=typeof args.at(-1)==='function'?args.pop():null;
   const operation=acquireWalletRows(this,query,statement,args,{
    waitMs:current.walletLockWaitMs,deadlineAt:current.walletLockDeadline,onContention:current.onWalletContention,
   });
   if(callback){void operation.then(result=>callback(null,result),error=>callback(error));return;}
   return operation;
  }
  if(current?.readOnly===true){
   const text=typeof statement==='string'?statement:statement?.text;
   const snapshot=text===lockSql?lockSql.slice(0,-' FOR UPDATE'.length)
    :text===singleBalanceSql?singleBalanceSql.slice(0,-' FOR SHARE'.length)
    :kind==='player'?text.slice(0,-' FOR SHARE OF p,u'.length):null;
   if(snapshot){
    if(typeof statement==='string')statement=snapshot;
    else{statement={...statement,text:snapshot};delete statement.name;}
    note();
   }
  }
  if(typeof current?.readOnly==='boolean'&&typeof statement==='string'&&Array.isArray(args[0])&&args[0].length&&statement.includes('$1')){
   statement=prepared(statement);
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
export function withWalletConnectionPool(pool,connectionString,operation,playLifecycle=false){
 installDriverAdapter();
 return scope.run({pool,connectionString,playLifecycle},operation);
}
export function withBalanceSnapshots(previous,{pool,env=process.env,now=Date.now,diagnose,queue,movementPool,movementQueue,walletLockAdmission=false,onWalletContention,observeTiming,resolveAffinity,retiredPool,retiredQueue,onRetired,onMovementJoined,recoverCredit,renewStake}={}){
 if(!previous?.fetch||!pool?.connect||!env.DATABASE_URL)throw Error('BALANCE_SNAPSHOT_CONFIGURATION');
 if(Boolean(movementPool)!==Boolean(movementQueue)||movementPool&&(typeof movementPool.connect!=='function'||typeof movementQueue.run!=='function'))throw Error('MOVEMENT_ISOLATION_CONFIGURATION');
 if(typeof walletLockAdmission!=='boolean'||walletLockAdmission&&!movementPool)throw Error('WALLET_LOCK_ADMISSION_CONFIGURATION');
 if(Boolean(retiredPool)!==Boolean(retiredQueue)||retiredPool&&(!resolveAffinity||typeof retiredPool.connect!=='function'||typeof retiredQueue.run!=='function'))throw Error('RETIRED_PLAY_ADMISSION_CONFIGURATION');
 installDriverAdapter();
 const posted=postedDebits(),coalesced=new Map(),inFlightMovements=new Map(),credits=pendingCredits();let nextMovementRejectionLog=0;
 return {...previous,async fetch(request,...context){
  const path=new URL(request.url).pathname,official=path==='/api/wallet/callback/credit'||path==='/api/wallet/callback/debit';
  if(request.method!=='POST'||(!official&&path!=='/api/csa/wallet')||!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type')||''))return previous.fetch(request,...context);
  const started=performance.now();
  let signedBytes;
  let message,balanceKey,movementKey,forwarded=request,positiveCreditReply;
  try{
   // Node's Request.clone() tees the stream through a MessageChannel. Under a
   // large burst that copy starves socket/PG events. Read once and forward the
   // exact signed bytes; never parse and re-encode the provider's payload.
   const raw=await readBody(request);
   forwarded=new Request(request,{body:new Uint8Array(raw)});
   if(verifySignature(request.headers,raw,{keyId:env.CSA_KEY_ID,secret:env.CSA_SECRET,now})){
    signedBytes=raw;
    const payload=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw));
    message=official?officialMovement(payload,path.endsWith('/credit')?'credit':'debit').message:validateMessage(payload);
    // The signed transaction id is authoritative. A header cannot create
    // a second identity for it or alias a different transaction.
    if((payload.session_id!=null||payload.play_session_id!=null)&&
       !await verifyDeclaredScope(pool,env.CSA_KEY_ID,payload,now()))
     return Response.json({status:'ERROR'},{headers:{'cache-control':'private, no-store'}});
    const key=request.headers.get('idempotency-key');
    if(message.type!=='balance'&&key!==null&&key!==message.transaction_id)
     return Response.json({status:'ERROR'},{headers:{'cache-control':'private, no-store'}});
    if(message.type==='balance')balanceKey=message.player_id+'\0'+createHash('sha256').update(raw).digest('hex');
    else if(movementQueue&&context.length===0)movementKey=movementIdentity(request,payload);
   }
  }catch{if(message||request.bodyUsed&&forwarded===request)return Response.json({status:'ERROR'},{headers:{'cache-control':'private, no-store'}});}
  if(!message)return previous.fetch(forwarded,...context);
  // Verify freshness on arrival. Only the in-process transport envelope may
  // age in a queue. Preserve every byte and the original transaction key,
  // using the same internal dispatch convention as the durable inbox.
  function admittedRequest(){
   if(performance.now()-started>=WALLET_WAIT_MS)throw Error('CALLBACK_WINDOW_ENDED');
   const timestamp=Number(forwarded.headers.get('x-csa-timestamp'));
   if(Math.abs(now()/1000-timestamp)<=50)return forwarded;
   const ts=String(Math.floor(now()/1000));
   const headers=new Headers(forwarded.headers);
   headers.set('x-csa-timestamp',ts);
   headers.set('x-csa-signature',createHmac('sha256',env.CSA_SECRET).update(ts+'.').update(signedBytes).digest('hex'));
   return new Request(forwarded.url,{method:'POST',headers,body:new Uint8Array(signedBytes)});
  }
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
      const job=admission.run(lane,async()=>{
       if(!official&&recoverCredit?.repeat&&message.type==='credit'&&!message.rollback&&message.amount>0){
        const verified=await recoverCredit.repeat(message);
        if(verified)return verified;
       }
       if(!official&&walletLockAdmission&&!useRetired&&movementKey&&message.type==='debit'&&!message.rollback){
        const receipt=await posted.read(movementKey,selectedPool,env.CSA_KEY_ID,message);
        if(receipt)return receipt;
       }
       const movement={
        pool:selectedPool,connectionString:env.DATABASE_URL,readOnly:false,walletLockAdmission,onWalletContention,
        // Only lock acquisition may repeat. Keep each checkout bounded.
        walletLockDeadline:Math.min(performance.now()+activeWalletLockWaitMs,started+WALLET_WAIT_MS),
        walletLockWaitMs:activeWalletLockWaitMs,
       };
       let reply;
       try{reply=await scope.run(movement,()=>previous.fetch(admittedRequest(),...context));}
       catch(error){
        // A lost connection after COMMIT cannot turn a posted award into a refusal.
        const verified=await recoverCredit?.lookup?.(message);
        if(verified)return verified;
        throw error;
       }
       return recoverCredit&&message.type==='credit'&&message.amount>0&&!message.rollback
        ?recoverCredit(reply,message,started):reply;
      });
      if(message.type==='credit'&&message.amount>0)credits.track(lane,admission,job);
      const response=await job;
      if(!useRetired&&response.ok)renewStake?.(message);
      if(diagnose)void diagnose(response,message).catch(()=>{});
      return response;
     }catch(error){if(!(error instanceof BalanceQueueError))throw error;
      const at=now();if(at>=nextMovementRejectionLog){nextMovementRejectionLog=at+60000;try{console.warn(JSON.stringify({event:'csa_movement_admission_rejected',code:error.code,financialWorkStarted:false}));}catch{}}
      return Response.json({status:'ERROR'},{headers:{'cache-control':'private, no-store'}});
     }
    }
    return await previous.fetch(forwarded,...context);
   }
   // Wait outside the shared read pool. Even on a refusal or a slow credit,
   // only a fresh, authorized database read determines the actual balance.
   if(movementQueue)await credits.wait(lane);
   const work=async()=>{
    const response=await scope.run({pool,connectionString:env.DATABASE_URL,readOnly:true},()=>previous.fetch(admittedRequest(),...context));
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
   // HTTP 200 also carries refusals. Measure only responses to primary
   // positive credit requests, without logging any identifier or amount.
   if(message.type==='credit'&&!message.rollback&&message.amount>0)positiveCreditReply=false;
   const pending=execute().then(captureResponse);
   inFlightMovements.set(movementKey,pending);
   try{
    const reply=await pending;
    if(positiveCreditReply===false)positiveCreditReply=acknowledged(reply);
    if(walletLockAdmission&&message.type==='debit'&&!message.rollback&&message.amount>0&&acknowledged(reply))posted.remember(movementKey);
    return new Response(reply.body,reply);
   }finally{
    // Only unresolved operations share a receipt. A later retry reaches the
    // durable journal and reads the authoritative balance again.
    inFlightMovements.delete(movementKey);
   }
  }finally{
   try {observeTiming?.(message.rollback?'rollback':message.type,performance.now()-started,positiveCreditReply,message.game_id);} catch {}
  }
 }};
}
