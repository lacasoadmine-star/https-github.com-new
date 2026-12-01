import {WalletAdapter,ApiError} from '../../public/wallet.mjs';
const ID='ssg72_multi_hot_40_v1';
const pins=model=>Object.fromEntries(['mathVersion','engineVersion','mathSha256'].map(k=>{if(typeof model?.[k]!=='string'||!model[k])throw Error('M40_MODEL_PIN_REQUIRED');return[k,model[k]];}));
// This title opts in to the current three-pin/session-guard protocol. The
// original adapter and every protected game's wire contract remain unchanged.
export class M40WalletAdapter extends WalletAdapter {
 async state(id,{allowBlocked=false}={}){if(id!==ID)throw Error('M40_GAME_IDENTITY');const state=await super.state(id);if(!/^[a-f0-9]{64}$/.test(state.sessionGuard??''))throw Error('M40_ACCOUNT_GUARD_REQUIRED');if(state.blockedByActiveGame&&!allowBlocked&&!this.pending()&&!this.pending(this.actionKey))throw Error('M40_OTHER_GAME_ACTIVE');this.serverGuard=state.sessionGuard;return state;}
 bind(sessionId,id){if(id!==ID)throw Error('M40_GAME_IDENTITY');super.bind(sessionId,id);this.serverGuard=null;}
 async spin(bet,model){
  if(this.busy)throw new ApiError('A round is already being confirmed.');
  let saved=this.pending();if(saved&&saved.bet!==bet)throw Error('PENDING_BET_CONFLICT');
  if(!saved){if(!this.serverGuard)throw Error('M40_ACCOUNT_GUARD_REQUIRED');saved={gameId:ID,bet,roundToken:crypto.randomUUID(),sessionId:this.sessionId,serverGuard:this.serverGuard,...pins(model)};this.storage.setItem(this.key,JSON.stringify(saved));}
  // A saved retry retains its original full identity and token. Never mutate
  // it to a newer law or create another debit after an uncertain response.
  const identity=pins(saved);this.busy=true;
  try{const result=await this.request('/api/slots/spin',{gameId:ID,bet:saved.bet,roundToken:saved.roundToken,sessionGuard:saved.serverGuard,...identity});
   if(result?.gameId!==ID||result.bet!==saved.bet||result.requestKey!==saved.roundToken||Object.keys(identity).some(key=>result[key]!==identity[key]))throw Error('M40_SPIN_RESPONSE_IDENTITY');return result;}
  finally{this.busy=false;}
 }
 async gamble(round,choice,expected={}){
  if(round?.gameId!==ID||!['RED','BLACK'].includes(choice))throw Error('M40_GAMBLE_IDENTITY');
  if(this.busy)throw new ApiError('A round is already being confirmed.');
  let saved=this.pending(this.actionKey);
  if(saved&&(saved.roundId!==round.roundId||saved.choice!==choice))throw Error('PENDING_GAMBLE_CONFLICT');
  if(!saved){
   if(!Number.isInteger(expected.expectedAttempt)||expected.expectedAttempt<1||expected.expectedAttempt>5||typeof expected.expectedStake!=='string')throw Error('M40_GAMBLE_STATE_REQUIRED');
   if(!this.serverGuard)throw Error('M40_ACCOUNT_GUARD_REQUIRED');saved={gameId:ID,bet:round.bet,roundId:round.roundId,choice,roundToken:crypto.randomUUID(),sessionId:this.sessionId,serverGuard:this.serverGuard,...pins(round),...expected};
   this.storage.setItem(this.actionKey,JSON.stringify(saved));
  }
  this.busy=true;
  try{const result=await this.request('/api/slots/gamble',{gameId:ID,roundId:saved.roundId,choice:saved.choice,roundToken:saved.roundToken,sessionGuard:saved.serverGuard,...pins(saved),expectedAttempt:saved.expectedAttempt,expectedStake:saved.expectedStake});
   if(result?.gameId!==ID||result.currency!=='ETB'||result.roundId!==saved.roundId||result.roundToken!==saved.roundToken||result.choice!==saved.choice||result.attempt!==saved.expectedAttempt||result.stake!==saved.expectedStake||Object.keys(pins(saved)).some(key=>result[key]!==saved[key]))throw Error('M40_GAMBLE_RESPONSE_IDENTITY');return result;}
  finally{this.busy=false;}
 }
}
