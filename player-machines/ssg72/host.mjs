import {WalletAdapter,definitelyRejected} from '../public/wallet.mjs';
import {validateModel} from '../public/contract.mjs';
import {requireMachine} from './registry.mjs';
import {activeRoundConflict} from './active-round.mjs';
const copy=value=>structuredClone(value);
const frozen=value=>{if(value&&typeof value==='object'){Object.values(value).forEach(frozen);Object.freeze(value);}return value;};
const money=value=>typeof value==='string'&&/^(0|[1-9][0-9]{0,12})\.[0-9]{2}$/.test(value);
const uuid=value=>typeof value==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(value);
const identity=model=>[model.mathVersion,model.engineVersion,model.mathSha256].join(':');

/** The PR25 wallet protocol, with a new machine identity and per-title receipt
 * verifier. It never supplies a game model, outcome, balance, artwork or RNG.
 * Slots using this protocol opt in explicitly; other game families need their
 * own verified protocol rather than borrowing a slot implementation.
 */
export function createPr25MachineHost({machineId,model:input,retainedModels=[],verifyReceipt,api=new WalletAdapter()}={}){
 const machine=requireMachine(machineId);
 if(typeof verifyReceipt!=='function'||!input||input.id!==machineId||input.currency!=='ETB'||
   !/^[a-f0-9]{64}$/i.test(input.mathSha256||'')||!Array.isArray(input.betLevels)||!input.betLevels.length||
   input.betLevels.some(b=>!money(b))||!input.mathVersion||!input.engineVersion||
   !Number.isSafeInteger(input.reels)||input.reels<3||!Number.isSafeInteger(input.rows)||input.rows<1||
   !Number.isSafeInteger(input.paylines)||input.paylines<1||!Number.isFinite(input.maxWinMultiplier)||input.maxWinMultiplier<1||
   !Array.isArray(input.linePaths)||input.linePaths.length!==input.paylines||input.linePaths.some(p=>!Array.isArray(p)||p.length!==input.reels||p.some(r=>!Number.isSafeInteger(r)||r<0||r>=input.rows))||
   !input.paytable||!Object.keys(input.paytable).length||!input.rules||!input.features||!Array.isArray(input.wheel?.values))throw Error('SSG72_MODEL_PIN_REQUIRED');
 const model=frozen(copy(input)),versions=new Map();
 for(const pin of [model,...retainedModels]){if(pin.id!==machineId||pin.currency!=='ETB'||!/^[a-f0-9]{64}$/i.test(pin.mathSha256||''))throw Error('SSG72_RETAINED_MODEL_IDENTITY');versions.set(identity(pin),frozen(copy(pin)));}
 let phase='DISCONNECTED',sessionId=null,bet=model.betLevels[0],lastRound=null,generation=0,closed=false,otherRoundBlocked=false;
 const samePending=expected=>{if(!expected)return false;let actual;try{actual=api.pending();}catch{return false;}return !!actual&&['sessionId','gameId','bet','roundToken','mathVersion','engineVersion','mathSha256'].every(k=>actual[k]===expected[k]);};
 const current=version=>{if(closed||version!==generation)throw Error('SSG72_STALE_SESSION');};
 function session(value){if(value?.authenticated!==true||value.currency!=='ETB'||!money(value.balance)||!/^[a-f0-9]{64}$/.test(value.sessionId||''))throw Error('SSG72_SIGN_IN_REQUIRED');return value;}
 async function sameSession(version){const next=session(await api.session());current(version);if(next.sessionId!==sessionId){phase='SIGNED_OUT';throw Error('SSG72_ACCOUNT_CHANGED');}return next;}
 function pinnedFor(pending){const pin=versions.get(identity(pending));if(!pin)throw Error('SSG72_RECOVERY_MODEL_UNAVAILABLE');return pin;}
 function validateState(state){if(!state||state.gameId!==machineId)throw Error('SSG72_STATE_IDENTITY');return state;}
 function validateAccepted(receipt,pin,stake){
  if(!receipt||receipt.gameId!==machineId||receipt.currency!=='ETB'||receipt.bet!==stake||!uuid(receipt.roundId)||
    identity(receipt)!==identity(pin))throw Error('SSG72_RECEIPT_IDENTITY');
  verifyReceipt(receipt,pin,stake);
  return frozen(copy(receipt));
 }
 function snapshot(){return frozen({machineId:machine.machineId,phase,bet,blockedByOtherGame:otherRoundBlocked,frontBetChoices:model.betLevels.slice(0,5),pending:!!api.pending(),lastRound:copy(lastRound)});}
 async function connect(){
  if(closed||!['DISCONNECTED','SIGNED_OUT'].includes(phase))throw Error('SSG72_CONNECT_PHASE');
  phase='CONNECTING';otherRoundBlocked=false;const version=++generation;
  try{const account=session(await api.session());current(version);sessionId=account.sessionId;api.bind(sessionId,machineId);
   const pending=api.pending();if(pending){pinnedFor(pending);bet=pending.bet;phase='RECOVERY_REQUIRED';return snapshot();}
   const remote=await api.model(machineId);current(version);validateModel(remote,model);if(remote.enabled!==true)throw Error('SSG72_GAME_UNAVAILABLE');
   validateState(await api.state(machineId));current(version);if(api.legacyPending())throw Error('SSG72_EXISTING_PENDING_ACTION');
   phase='READY';return snapshot();
  }catch(error){if(!closed&&version===generation&&phase!=='SIGNED_OUT')phase='DISCONNECTED';throw error;}
 }
 function selectBet(value){if(phase!=='READY'||api.pending()||!model.betLevels.includes(value))return false;bet=value;return true;}
 async function dispatch(recovery){
  if(closed||!(recovery?['RECOVERY_REQUIRED','WAITING_FOR_OTHER_GAME']:['READY']).includes(phase))throw Error('SSG72_BUSY');
  const saved=api.pending();if(recovery&&!saved)throw Error('SSG72_NO_PENDING_ROUND');
  if(!recovery&&saved){phase='RECOVERY_REQUIRED';throw Error('SSG72_RECOVERY_REQUIRED');}
  const pin=recovery?pinnedFor(saved):model,stake=recovery?saved.bet:bet,version=generation;phase='CONFIRMING';otherRoundBlocked=false;let owned=null;
  try{await sameSession(version);
   if(!recovery){const remote=await api.model(machineId);current(version);validateModel(remote,pin);
    if(remote.enabled!==true)throw Error('SSG72_GAME_UNAVAILABLE');validateState(await api.state(machineId));current(version);}
   const request=api.spin(stake,pin);owned=copy(api.pending());const raw=await request;current(version);
   if(!samePending(owned))throw Error('SSG72_RECOVERY_REQUEST_CHANGED');
   const accepted=validateAccepted(raw,pin,stake);
   api.complete();lastRound=accepted;phase='PRESENTING';return accepted;
  }catch(error){if(!closed&&version===generation&&phase!=='SIGNED_OUT'){
    if(owned&&!samePending(owned)){otherRoundBlocked=false;phase=api.pending()?'RECOVERY_REQUIRED':'READY';}
    else if(owned&&activeRoundConflict(error,machineId)){
     otherRoundBlocked=true;phase='WAITING_FOR_OTHER_GAME';
     error.userMessage='Another game has an unfinished round. Finish it in the Player lobby, then retry this saved request.';
    }
    else if(definitelyRejected(error)&&owned&&samePending(owned)){api.complete();phase='READY';}
    else phase=api.pending()?'RECOVERY_REQUIRED':'READY';
   }throw error;}
 }
 function finishPresentation(roundId){if(phase!=='PRESENTING'||lastRound?.roundId!==roundId)return false;phase='READY';return true;}
 function close(){if(closed)return;closed=true;generation++;phase='CLOSED';api.close();}
 return Object.freeze({connect,selectBet,spin:()=>dispatch(false),recover:()=>dispatch(true),finishPresentation,snapshot,close});
}
