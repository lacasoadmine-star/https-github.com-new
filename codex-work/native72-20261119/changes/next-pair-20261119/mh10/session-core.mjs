// Existing Player routes remain authoritative for results and wallet balances.
// This adapter owns only request identity, permitted selection, and presentation.
export const GAME_ID='fresh_multihot10';
const REELS=5,ROWS=3,SYMBOLS=['seven','bell','grape','watermelon','lemon','plum','orange','cherry'];
const PHASE={disconnected:'DISCONNECTED',connecting:'CONNECTING',ready:'READY',waiting:'WAITING_FOR_RESULT',requesting:'REQUESTING_RESULT',showing:'SHOWING_RESULT',unavailable:'UNAVAILABLE'};
const uuidPattern=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const identityKeys=['mathVersion','engineVersion','mathSha256'];
export function money(value){if(typeof value!=='string'||!/^(0|[1-9]\d{0,12})\.\d{2}$/.test(value))throw Error('INVALID_MONEY');return BigInt(value.replace('.',''));}
export function allowedBets(values){
 if(!Array.isArray(values)||!values.length)throw Error('NO_AVAILABLE_BETS');
 values.forEach(value=>{if(money(value)<=0n)throw Error('INVALID_BET_LEVELS');});
 if(new Set(values).size!==values.length)throw Error('INVALID_BET_LEVELS');
 const permitted=values.filter(value=>money(value)>=100n&&money(value)<=4000000n);
 if(!permitted.length)throw Error('NO_AVAILABLE_BETS');
 return permitted;
}

// These named responses are established pre-settlement refusals (or rollback).
// An unclassified 503, abort, or unreadable receipt retains its original token.
export function definitelyRejected(error){
 const status=error?.status,code=error?.code;
 return ([400,402,422].includes(status)&&['MINIMUM_BET_ONE_ETB','GAME_BET_OR_TOKEN_INVALID','INVALID_AMOUNT','INSUFFICIENT_FUNDS','INVALID_CHOICE','INVALID_ACTION'].includes(code))||
  (status===409&&['GAMBLE_NOT_AVAILABLE','GAMBLE_EXPIRED','GAMBLE_LIMIT','GAMBLE_STAKE_LIMIT','GAMBLE_STATE_CHANGED','NO_GAMBLE_WINNINGS','COLLECT_BONUS_FIRST','GAME_RULES_UPDATED_RELOAD'].includes(code))||
  (status===503&&['HOUSE_RESERVE_INSUFFICIENT','GAME_UNAVAILABLE','SLOT_RELEASE_NOT_ENABLED'].includes(code));
}
export class ApiError extends Error {
 constructor(code,status=0){super(code);this.name='ApiError';this.code=code;this.status=status;this.definiteRejection=definitelyRejected(this);}
}
function stale(){return Object.assign(Error('STALE_RESPONSE'),{code:'STALE_RESPONSE',stale:true});}
export function transport(fetcher=fetch){
 return async(path,body)=>{
  const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),20000);
  try{
   const response=await fetcher(path,{method:body?'POST':'GET',credentials:'same-origin',cache:'no-store',redirect:'error',signal:controller.signal,headers:{accept:'application/json',...(body?{'content-type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
   let data;try{data=await response.json();}catch{throw new ApiError('UNREADABLE_RESPONSE',response.status);}
   if(!response.ok)throw new ApiError(typeof data?.detail==='string'?data.detail:'HTTP_'+response.status,response.status);
   return data;
  }finally{clearTimeout(timeout);}
 };
}

export function validateResult(result,request,model){
 if(!result||result.gameId!==GAME_ID||result.bet!==request.bet||result.currency!=='ETB'||typeof result.isFree!=='boolean'||!uuidPattern.test(result.roundId||''))throw Error('INVALID_RESULT');
 for(const key of identityKeys)if(result[key]!==request[key])throw Error('MODEL_MISMATCH');
 const wallet=result.walletReceipt;
 if(!wallet||wallet.currency!=='ETB'||money(wallet.balanceBefore)-money(wallet.chargedStake)+money(wallet.finalWin)!==money(wallet.balanceAfter)||money(wallet.chargedStake)!==(result.isFree?0n:money(request.bet))||money(wallet.finalWin)!==money(result.finalWin))throw Error('INVALID_RECEIPT');
 if(result.balanceAfter!==undefined&&result.balanceAfter!==wallet.balanceAfter)throw Error('INVALID_RECEIPT');
 if(result.isFree&&!model.features?.freeSpins?.spins)throw Error('UNSUPPORTED_FREE_SPIN');
 if(!Array.isArray(result.grid)||result.grid.length!==model.rows||result.grid.some(row=>!Array.isArray(row)||row.length!==model.reels||row.some(symbol=>!model.symbols.includes(symbol))))throw Error('INVALID_GRID');
 if(!model.wheel.values.includes(result.wheelMultiplier))throw Error('INVALID_MULTIPLIER');
 if(!Array.isArray(result.winLines)||result.winLines.some(line=>!Array.isArray(line.positions)||line.positions.some(position=>{const y=Array.isArray(position)?position[0]:position?.row,x=Array.isArray(position)?position[1]:position?.col;return !Number.isInteger(x)||!Number.isInteger(y)||x<0||x>=model.reels||y<0||y>=model.rows;})))throw Error('INVALID_LINES');
 return structuredClone(result);
}
export function validateGamble(result,pending,model){
 const wallet=result?.walletReceipt,colour=result?.revealed??result?.cardColor;
 if(!result||result.roundId!==pending.roundId||result.choice!==pending.choice||result.attempt!==pending.expectedAttempt||!['RED','BLACK'].includes(colour)||result.won!==(colour===pending.choice)||result.maxAttempts!==model.features?.gambleRounds||result.attempt>result.maxAttempts||money(result.payout)!==(result.won?2n*money(pending.expectedStake):0n))throw Error('INVALID_GAMBLE');
 if(!wallet||wallet.currency!=='ETB'||money(wallet.chargedStake)!==money(pending.expectedStake)||money(wallet.finalWin)!==money(result.payout)||wallet.balanceAfter!==result.balanceAfter||money(wallet.balanceBefore)-money(wallet.chargedStake)+money(wallet.finalWin)!==money(wallet.balanceAfter))throw Error('INVALID_GAMBLE');
 return structuredClone(result);
}
function validateAccount(snapshot){
 if(!snapshot?.authenticated||snapshot.currency!=='ETB'||snapshot.game?.id!==GAME_ID||!/^[a-f0-9]{64}$/.test(snapshot.sessionGuard||''))throw Error('SESSION_UNAVAILABLE');
 money(snapshot.balance);const game=snapshot.game;
 if(game.reels!==REELS||game.rows!==ROWS||typeof game.mathVersion!=='string'||!game.mathVersion||typeof game.engineVersion!=='string'||!game.engineVersion||!/^[a-f0-9]{64}$/.test(game.mathSha256||'')||!Array.isArray(game.symbols)||game.symbols.length!==SYMBOLS.length||new Set(game.symbols).size!==SYMBOLS.length||game.symbols.some(symbol=>!SYMBOLS.includes(symbol))||!Array.isArray(game.wheel?.values)||!game.wheel.values.length||game.wheel.values.some(value=>![1,2,3,4,5].includes(value)))throw Error('MODEL_UNAVAILABLE');
 const copy=structuredClone(snapshot);copy.game.betLevels=allowedBets(game.betLevels);copy.game.minimumStake='1.00';copy.game.maximumStake='40000.00';return copy;
}

export class Session {
 constructor({request,transport:adapter,storage,uuid=()=>crypto.randomUUID(),gameId=GAME_ID,layout,legacy,legacyKey}={}){
  if(gameId!==GAME_ID||layout&&(layout.reels!==REELS||layout.rows!==ROWS))throw Error('PRESENTATION_MODEL_MISMATCH');
  Object.assign(this,{request,adapter,storage,uuid,legacy,legacyKey});this.gameId=GAME_ID;this.key='zplay.fresh.20261114.'+GAME_ID;
  this.phase=PHASE.disconnected;this.pending=null;this.busy=false;this.inflight=null;this.operation=null;this.generation=0;this.disposed=false;
 }
 stateRequest(){return this.adapter?this.adapter.state():this.request('/api/slots/fresh-state?gameId='+encodeURIComponent(GAME_ID));}
 actionRequest(kind,payload){return this.adapter?(kind==='gamble'?this.adapter.gamble(payload):this.adapter.spin(payload)):this.request(kind==='gamble'?'/api/slots/gamble':'/api/slots/spin',payload);}
 binding(){return this.account&&this.phase!==PHASE.disconnected?Object.freeze({generation:this.generation,sessionGuard:this.account.sessionGuard,gameId:GAME_ID}):null;}
 isCurrent(binding){return !!binding&&!this.disposed&&this.phase!==PHASE.disconnected&&binding.generation===this.generation&&binding.sessionGuard===this.account?.sessionGuard&&binding.gameId===GAME_ID;}
 invalidate(reason='SESSION_CHANGED'){this.generation++;this.operation=null;this.inflight=null;this.busy=false;this.pending=null;this.phase=PHASE.disconnected;this.invalidatedBy=reason;}
 dispose(){this.invalidate('DISPOSED');this.disposed=true;}
 readyPhase(account=this.account){return account?.game.enabled&&account.game.freshReleaseReady&&!account.blockedByActiveGame&&account.game.wagerAvailability!=='house_capacity'?PHASE.ready:PHASE.unavailable;}
 readPending(raw,account=this.account){
  if(raw===null)return null;
  let pending;try{pending=JSON.parse(raw);}catch{throw Error('SAVED_ACTION_INVALID');}
  if(!pending||pending.gameId!==GAME_ID||pending.sessionGuard!==account.sessionGuard||!uuidPattern.test(pending.roundToken||''))throw Error('PENDING_MISMATCH');
  if(pending.kind==='gamble'){
   if(!uuidPattern.test(pending.roundId||'')||!['RED','BLACK'].includes(pending.choice)||!Number.isInteger(pending.expectedAttempt)||pending.expectedAttempt<1||pending.expectedAttempt>account.game.features?.gambleRounds||money(pending.expectedStake)<=0n)throw Error('EXISTING_GAMBLE_RECOVERY_REQUIRED');
  }else{
   if(pending.kind!==undefined||money(pending.bet)<=0n||typeof pending.mathVersion!=='string'||!pending.mathVersion||typeof pending.engineVersion!=='string'||!pending.engineVersion||!/^[a-f0-9]{64}$/.test(pending.mathSha256||''))throw Error('SAVED_ACTION_INVALID');
  }
  return pending;
 }
 migrateLegacy(account){
  let saved=this.storage.getItem(this.key);
  const legacy=this.legacy||(this.legacyKey?{storage:this.storage,key:this.legacyKey}:null);
  if(!legacy)return saved;
  const raw=legacy.storage.getItem(legacy.key);if(!raw)return saved;
  let record;try{record=JSON.parse(raw);}catch{throw Error('LEGACY_ROUND_SESSION_MISMATCH');}
  if(record.guard!==account.sessionGuard||!['spin','gamble'].includes(record.kind)||record.body?.sessionGuard!==account.sessionGuard||GAME_ID==='fresh_multihot10'&&record.game&&record.game!=='002-multi-hot-10')throw Error('LEGACY_ROUND_SESSION_MISMATCH');
  const converted={...record.body,gameId:GAME_ID,...(record.kind==='gamble'?{kind:'gamble'}:{})};
  if(record.kind==='spin'&&record.body.gameId!==GAME_ID)throw Error('LEGACY_ROUND_GAME_MISMATCH');
  const value=JSON.stringify(converted);this.readPending(value,account);
  if(saved){const current=this.readPending(saved,account),keys=new Set([...Object.keys(current),...Object.keys(converted)]);if([...keys].some(key=>current[key]!==converted[key]))throw Error('MULTIPLE_PENDING_ROUNDS');}
  if(legacy.storage.getItem(legacy.key)!==raw||this.storage.getItem(this.key)!==saved)throw stale();
  if(!saved){this.storage.setItem(this.key,value);saved=value;}
  if(legacy.storage.getItem(legacy.key)!==raw||this.storage.getItem(this.key)!==saved)throw stale();
  legacy.storage.removeItem(legacy.key);
  return saved;
 }
 async connect(){
  if(this.disposed)throw Error('DISPOSED');
  const operation={type:'connect',generation:++this.generation};this.operation=operation;this.inflight=null;this.pending=null;this.busy=true;this.phase=PHASE.connecting;
  try{
   const snapshot=await this.stateRequest();if(this.operation!==operation||this.generation!==operation.generation||this.disposed)throw stale();
   const account=validateAccount(snapshot);
   if(GAME_ID==='fresh_multihot10'&&this.storage.getItem('superwin.new74.002-multi-hot-10.pending.v1'))throw Error('EXISTING_CLIENT_ROUND_PENDING');
   const raw=this.migrateLegacy(account),pending=this.readPending(raw,account);
   this.account=account;this.pending=pending;this.phase=pending?PHASE.waiting:this.readyPhase(account);return account;
  }catch(error){if(this.operation===operation)this.phase=PHASE.disconnected;throw error;}
  finally{if(this.operation===operation){this.operation=null;this.busy=false;}}
 }
 requireReady(){
  if(this.disposed||this.phase!==PHASE.ready||this.busy||this.operation||this.pending)throw Error('NOT_READY');
  const saved=this.storage.getItem(this.key);
  if(saved!==null){this.pending=this.readPending(saved);this.phase=PHASE.waiting;throw Error('SAVED_ACTION_REQUIRES_RECONCILIATION');}
 }
 save(pending){
  if(!uuidPattern.test(pending.roundToken||''))throw Error('INVALID_ROUND_TOKEN');
  if(this.storage.getItem(this.key)!==null)throw Error('SAVED_ACTION_REQUIRES_RECONCILIATION');
  this.storage.setItem(this.key,JSON.stringify(pending));this.pending=pending;
 }
 async spin(bet){
  this.requireReady();if(money(bet)<100n||money(bet)>4000000n||!this.account.game.betLevels.includes(bet))throw Error('INVALID_BET');
  if(money(bet)>money(this.account.balance))throw Error('INSUFFICIENT_FUNDS');
  const game=this.account.game;
  this.save({gameId:GAME_ID,bet,roundToken:this.uuid(),sessionGuard:this.account.sessionGuard,mathVersion:game.mathVersion,engineVersion:game.engineVersion,mathSha256:game.mathSha256});
  return this.send(false);
 }
 async gamble(choice){
  this.requireReady();const gamble=this.account.round?.gamble,result=this.account.round?.result;
  if(!gamble?.available||!result||!['RED','BLACK'].includes(choice)||!Number.isInteger(gamble.attempt)||gamble.attempt<0||gamble.attempt>=this.account.game.features.gambleRounds||money(gamble.stake)<=0n)throw Error('GAMBLE_UNAVAILABLE');
  this.save({gameId:GAME_ID,kind:'gamble',roundId:result.roundId,choice,roundToken:this.uuid(),sessionGuard:this.account.sessionGuard,expectedAttempt:gamble.attempt+1,expectedStake:gamble.stake});
  return this.send(false);
 }
 async recover(){if(this.disposed||!this.pending||this.busy||this.operation)throw Error('NOT_RECOVERABLE');return this.send(true);}
 retry(){return this.recover();}
 owns(operation){
  return !this.disposed&&this.operation===operation&&this.generation===operation.generation&&this.account===operation.account&&this.account?.sessionGuard===operation.guard&&this.pending===operation.pending&&this.storage.getItem(this.key)===operation.serialized;
 }
 assertOwner(operation){if(!this.owns(operation))throw stale();}
 send(replay){
  const pending=this.pending,serialized=this.storage.getItem(this.key);
  if(!pending||serialized===null||JSON.stringify(pending)!==JSON.stringify(this.readPending(serialized)))throw stale();
  const operation={pending,serialized,generation:this.generation,guard:this.account.sessionGuard,account:this.account,model:this.account.game};
  this.operation=operation;this.busy=true;this.phase=PHASE.requesting;
  const promise=(async()=>{
   try{
    await Promise.resolve();this.assertOwner(operation);
    const {kind,...payload}=pending;if(kind==='gamble')delete payload.gameId;
    const raw=await this.actionRequest(kind,{...payload,...(replay?{replayOnly:true}:{})});this.assertOwner(operation);
    const result=kind==='gamble'?validateGamble(raw,pending,operation.model):validateResult(raw,pending,operation.model);let refreshed;
    if(replay){
     const snapshot=await this.stateRequest();this.assertOwner(operation);refreshed=validateAccount(snapshot);
     if(refreshed.sessionGuard!==operation.guard)throw Error('ACCOUNT_CHANGED');
    }
    this.assertOwner(operation);this.storage.removeItem(this.key);this.pending=null;this.result=result;
    if(refreshed)this.account=refreshed;else this.account.balance=result.walletReceipt.balanceAfter;
    this.phase=PHASE.showing;return result;
   }catch(error){
    if(this.operation===operation&&this.generation===operation.generation){
     if(this.owns(operation)){
      if(!replay&&definitelyRejected(error)){
       this.storage.removeItem(this.key);this.pending=null;
       this.phase=['GAME_RULES_UPDATED_RELOAD','GAME_UNAVAILABLE','SLOT_RELEASE_NOT_ENABLED'].includes(error.code)?PHASE.unavailable:this.readyPhase();
       error.definiteRejection=true;
      }else this.phase=PHASE.waiting;
     }else this.invalidate('SAVED_ACTION_CHANGED');
    }
    throw error;
   }finally{
    if(this.operation===operation){this.operation=null;this.busy=false;this.inflight=null;}
   }
  })();
  this.inflight=promise;return promise;
 }
 stop(){this.stopRequested=true;return this.phase===PHASE.showing;}
 async finish(){if(this.phase!==PHASE.showing)throw Error('NOT_REVEALING');return this.connect();}
 finishReveal(){return this.finish();}
 validate(result,pending){return validateResult(result,pending,this.account.game);}
 validateGamble(result,pending){return validateGamble(result,pending,this.account.game);}
}
