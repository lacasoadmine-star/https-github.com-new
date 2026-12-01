import {randomUUID} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {GAME_ID,MODEL,IDENTITY,fail,cents,cash,createM40Sampler,createSecureIndex,roundFromStops} from './model.mjs';

const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const pins=Object.keys(IDENTITY),digest=/^[a-f0-9]{64}$/i;
const allowedSpin=new Set(['gameId','bet','roundToken','sessionGuard','identity',...pins,'replayOnly']);
const allowedGamble=new Set(['gameId','roundId','roundToken','choice','expectedAttempt','expectedStake','sessionGuard','identity',...pins,'replayOnly']);
const required=['authenticate','transaction','lockWallets','move','balance','houseFor','hash','accepting','assertNoActive','assertPlayerCapacity','activeRound'];
const minor=value=>{try{if(typeof value==='number'&&!Number.isSafeInteger(value))throw Error();const n=BigInt(value);if(n>=0n)return n;}catch{}fail('INVALID_EXISTING_WALLET_BALANCE');};
export const SQL=Object.freeze({
  oldSpin:'SELECT request_hash,result_json FROM sw_nine.game_rounds WHERE user_id=$1 AND request_key=$2',
  oldAction:'SELECT request_hash,result_json FROM sw_nine.actions WHERE user_id=$1 AND request_key=$2',
  spinCollision:'SELECT 1 FROM sw_nine.game_rounds WHERE user_id=$1 AND request_key=$2',
  actionCollision:'SELECT 1 FROM sw_nine.actions WHERE user_id=$1 AND request_key=$2',
  parent:'SELECT * FROM sw_nine.game_rounds WHERE round_id=$1 AND user_id=$2 FOR UPDATE',
  latest:"SELECT r.* FROM sw_nine.game_rounds r LEFT JOIN sw_rebuild.rounds c ON c.id='nine:'||r.round_id::text WHERE r.user_id=$1 AND r.game_id=$2 ORDER BY c.settled_order DESC NULLS LAST,r.created_at DESC,r.round_id DESC LIMIT 1",
  lastGamble:"SELECT attempt,result_json FROM sw_nine.actions WHERE parent_id=$1 AND kind='GAMBLE' ORDER BY attempt DESC LIMIT 1",
  order:'SELECT settled_order FROM sw_rebuild.rounds WHERE id=$1 AND user_id=$2',
  newer:'SELECT 1 FROM sw_rebuild.rounds WHERE user_id=$1 AND settled_order>$2::bigint LIMIT 1',
  recordSpin:'INSERT INTO sw_nine.game_rounds(round_id,user_id,game_id,bet,base_bet,total_win,wheel_multiplier,request_key,request_hash,result_json,math_sha256,is_free) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)',
  recordShared:'INSERT INTO sw_rebuild.rounds(id,user_id,game,bet,payout,outcome) VALUES($1,$2,$3,$4,$5,$6)',
  recordAction:'INSERT INTO sw_nine.actions(id,parent_id,user_id,kind,request_key,request_hash,attempt,result_json) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',
});

/** New M40 routes within the existing authenticated host. No listener, schema,
 * account, migration, balance seed or external service is created here.
 * dependencies MUST be the final reservation-aware facade. guardLegacy and
 * guardLegacyAction MUST be the existing requested90 ownership guards.
 */
export function createM40Binding({dependencies:d,guardLegacy,guardLegacyAction,
  releaseEnabled=()=>false,gambleEnabled=()=>false,origin,
  fixture=null}={}){
  for(const key of required)if(typeof d?.[key]!=='function')fail('M40_FINAL_DEPENDENCY_REQUIRED_'+key);
  if(typeof guardLegacy!=='function'||typeof guardLegacyAction!=='function'||
     typeof releaseEnabled!=='function'||typeof gambleEnabled!=='function'||typeof origin!=='string'||!origin)fail('M40_EXISTING_HOST_GUARD_REQUIRED');
  // Injection exists only in an explicitly labelled isolated fixture. Runtime
  // integration supplies none, and request bodies cannot select any source.
  if(fixture&&fixture.isolated!==true)fail('M40_ISOLATED_FIXTURE_REQUIRED');
  const sample=fixture?.sample??createM40Sampler(),colorIndex=fixture?.colorIndex??createSecureIndex(),
    nextId=fixture?.uuid??randomUUID,now=fixture?.now??(()=>Date.now());
  const enabled=()=>d.accepting()===true&&releaseEnabled()===true;
  const x2Enabled=()=>enabled()&&gambleEnabled()===true;
  const publicModel=()=>({...structuredClone(MODEL),enabled:enabled(),gambleEnabled:x2Enabled()});
  function publicGames(existing){
    if(!Array.isArray(existing)||existing.some(game=>game.id===GAME_ID))fail('M40_ADDITIVE_CATALOGUE_CONFLICT');
    return [...existing,publicModel()];
  }
  async function authenticate(request){
    if(!(request instanceof Request))fail('INVALID_EXISTING_REQUEST',400);
    const userId=await d.authenticate(request);
    const cookie=request.headers.get('cookie')?.match(/(?:^|;\s*)sw_session=([a-f0-9]{64})(?:;|$)/i)?.[1];
    if(typeof userId!=='string'||!userId||!cookie)fail('PLAYER_LOGIN_REQUIRED',401);
    const sessionGuard=d.hash('fresh-account-session-v1\0'+userId+'\0'+cookie);
    if(!digest.test(sessionGuard??''))fail('EXISTING_SESSION_HASH_INVALID');
    return {userId,sessionGuard};
  }
  function validateBody(body,account,allowed){
    if(!body||typeof body!=='object'||Array.isArray(body)||body.gameId!==GAME_ID||!uuid.test(body.roundToken??''))fail('GAME_BET_OR_TOKEN_INVALID',400);
    if(body.sessionGuard!==account.sessionGuard||body.identity!==undefined&&body.identity!==account.userId)fail('PLAYER_SESSION_CHANGED',403);
    if(Object.keys(body).some(key=>!allowed.has(key)))fail('CLIENT_MATH_OR_PROFILE_OVERRIDE_NOT_ALLOWED',400);
    if(body.replayOnly!==undefined&&typeof body.replayOnly!=='boolean')fail('INVALID_REPLAY_FLAG',400);
  }
  function requirePins(body){if(pins.some(key=>body[key]!==IDENTITY[key]))fail('GAME_RULES_UPDATED_RELOAD',409);}
  async function lockedTransaction(request,userId,operation){
    return d.transaction(async client=>{
      if(await d.authenticate(request,client,true)!==userId)fail('PLAYER_SESSION_CHANGED',403);
      const locked=await d.lockWallets(client,userId),houseId=d.houseFor(userId);
      if(!Array.isArray(locked)||typeof houseId!=='string'||houseId===userId||!locked.some(w=>w.id===userId)||!locked.some(w=>w.id===houseId))fail('PLAYER_OR_HOUSE_WALLET_MISSING');
      return operation(client,houseId);
    });
  }
  async function balances(client,userId,houseId){return [minor(await d.balance(client,userId)),minor(await d.balance(client,houseId))];}
  function walletReceipt(before,stake,win,after){
    if(before<stake||before-stake+win!==after)fail('EXISTING_LEDGER_SETTLEMENT_MISMATCH');
    return {currency:'ETB',balanceBefore:cash(before),chargedStake:cash(stake),finalWin:cash(win),balanceAfter:cash(after),netChange:cash(win-stake)};
  }
  function savedSpin(receipt,body){
    if(!receipt||receipt.gameId!==GAME_ID||receipt.kind!=='SPIN'||receipt.requestKey!==body.roundToken||receipt.bet!==body.bet||
      !uuid.test(receipt.roundId??'')||pins.some(key=>receipt[key]!==body[key])||receipt.walletSettled!==true||
      receipt.currency!=='ETB')fail('STORED_ROUND_INTEGRITY_MISMATCH');
    const wallet=receipt.walletReceipt;
    if(!wallet||cents(wallet.balanceBefore)-cents(wallet.chargedStake)+cents(wallet.finalWin)!==cents(wallet.balanceAfter)||wallet.finalWin!==receipt.finalWin||wallet.chargedStake!==receipt.bet)fail('STORED_ROUND_INTEGRITY_MISMATCH');
    const expected=roundFromStops({bet:receipt.bet,roundId:receipt.roundId,stops:receipt.stops,wheel:receipt.wheelMultiplier});
    if(Object.entries(expected).some(([key,value])=>!isDeepStrictEqual(receipt[key],value)))fail('STORED_ROUND_INTEGRITY_MISMATCH');
    if(['balanceBefore','chargedStake','finalWin','balanceAfter'].some(key=>receipt[key]!==wallet[key]))fail('STORED_ROUND_INTEGRITY_MISMATCH');
    return receipt;
  }
  async function spin(request,body){
    const account=await authenticate(request);validateBody(body,account,allowedSpin);
    const {userId}=account;
    const fingerprint=d.hash(JSON.stringify({uid:userId,gameId:GAME_ID,bet:body.bet,action:'SPIN',...Object.fromEntries(pins.map(key=>[key,body[key]]))}));
    return lockedTransaction(request,userId,(client,houseId)=>guardLegacy(client,{userId,gameId:GAME_ID,requestKey:body.roundToken,kind:'SPIN'},async()=>{
      const old=await client.query(SQL.oldSpin,[userId,body.roundToken]);
      if(old.rowCount){if(old.rows[0].request_hash!==fingerprint)fail('IDEMPOTENCY_PARAMETER_CONFLICT',409);return savedSpin(old.rows[0].result_json,body);}
      if((await client.query(SQL.actionCollision,[userId,body.roundToken])).rowCount)fail('IDEMPOTENCY_PARAMETER_CONFLICT',409);
      if(body.replayOnly===true)fail('ROUND_NOT_FOUND',404);
      if(!enabled())fail('SLOT_RELEASE_NOT_ENABLED');
      requirePins(body);
      if(!MODEL.betLevels.includes(body.bet))fail('GAME_BET_OR_TOKEN_INVALID',400);
      const stake=cents(body.bet);
      await d.assertNoActive(client,userId);
      const [before,reserve]=await balances(client,userId,houseId),liability=stake*2500n;
      if(before<stake)fail('INSUFFICIENT_FUNDS',402);
      if(reserve<liability)fail('HOUSE_RESERVE_INSUFFICIENT');
      await d.assertPlayerCapacity(client,userId,before,stake,liability);
      const roundId=nextId();if(!uuid.test(roundId))fail('M40_ROUND_ID_INVALID');
      const result=sample({bet:body.bet,roundId});
      const checked=roundFromStops({bet:body.bet,roundId,stops:result.stops,wheel:result.wheelMultiplier});
      if(!isDeepStrictEqual(result,checked))fail('M40_SAMPLED_OUTCOME_INTEGRITY');
      const win=cents(result.finalWin);
      await d.move(client,userId,roundId,GAME_ID,'BET',stake,userId,houseId);
      fixture?.fault?.('after_debit');
      if(win>0n)await d.move(client,userId,roundId,GAME_ID,'WIN',win,houseId,userId);
      fixture?.fault?.('after_credit');
      const [after,houseAfter]=await balances(client,userId,houseId);
      if(houseAfter!==reserve+stake-win)fail('EXISTING_LEDGER_SETTLEMENT_MISMATCH');
      const wallet=walletReceipt(before,stake,win,after);
      Object.assign(result,wallet,{walletReceipt:wallet,walletSettled:true,requestKey:body.roundToken,
        win:cash(win),totalWinningLines:result.winLines.length});
      await client.query(SQL.recordSpin,[roundId,userId,GAME_ID,String(stake),String(stake),String(win),result.wheelMultiplier,body.roundToken,fingerprint,JSON.stringify(result),MODEL.mathSha256,false]);
      await client.query(SQL.recordShared,['nine:'+roundId,userId,GAME_ID,String(stake),String(win),JSON.stringify(result)]);
      fixture?.fault?.('before_commit');
      return result;
    }));
  }
  async function isLatest(client,userId,roundId){
    const order=await client.query(SQL.order,['nine:'+roundId,userId]);
    if(order.rowCount!==1||order.rows[0].settled_order===undefined||order.rows[0].settled_order===null)fail('M40_SHARED_ROUND_ORDER_REQUIRED');
    return (await client.query(SQL.newer,[userId,String(order.rows[0].settled_order)])).rowCount===0;
  }
  function validateParent(parent){
    const receipt=parent?.result_json;
    if(parent?.game_id!==GAME_ID||receipt?.gameId!==GAME_ID||receipt.kind!=='SPIN'||receipt.roundId!==parent.round_id||
      !uuid.test(parent.round_id??'')||pins.some(key=>receipt[key]!==IDENTITY[key])||
      cents(receipt.finalWin)!==minor(parent.total_win)||!Number.isFinite(new Date(parent.created_at).getTime()))fail('STORED_ROUND_INTEGRITY_MISMATCH');
    savedSpin(receipt,{bet:receipt.bet,roundToken:receipt.requestKey,...IDENTITY});
    return receipt;
  }
  async function gamblePosition(client,parent){
    validateParent(parent);
    const rows=await client.query(SQL.lastGamble,[parent.round_id]),last=rows.rows[0];
    if(last&&(last.result_json?.gameId!==GAME_ID||last.result_json.roundId!==parent.round_id||last.result_json.kind!=='GAMBLE'||last.result_json.attempt!==Number(last.attempt)||pins.some(key=>last.result_json[key]!==IDENTITY[key])))fail('STORED_ACTION_INTEGRITY_MISMATCH');
    return {attempt:Number(last?.attempt??0)+1,stake:last?cents(last.result_json.payout):minor(parent.total_win),
      lastResult:last?structuredClone(last.result_json):null};
  }
  async function gamble(request,body){
    const account=await authenticate(request);validateBody(body,account,allowedGamble);
    if(!uuid.test(body.roundId??'')||!['RED','BLACK'].includes(body.choice)||!Number.isSafeInteger(body.expectedAttempt)||body.expectedAttempt<1)fail('INVALID_ACTION',400);
    cents(body.expectedStake);
    const {userId}=account;
    const fingerprint=d.hash(JSON.stringify({uid:userId,kind:'GAMBLE',gameId:GAME_ID,roundId:body.roundId,choice:body.choice,expectedAttempt:body.expectedAttempt,expectedStake:body.expectedStake,...Object.fromEntries(pins.map(key=>[key,body[key]]))}));
    return lockedTransaction(request,userId,(client,houseId)=>guardLegacyAction(client,{userId,roundId:body.roundId,requestKey:body.roundToken,kind:'GAMBLE'},async()=>{
      const old=await client.query(SQL.oldAction,[userId,body.roundToken]);
      if(old.rowCount){
        if(old.rows[0].request_hash!==fingerprint)fail('IDEMPOTENCY_PARAMETER_CONFLICT',409);
        const receipt=old.rows[0].result_json;
        if(receipt?.gameId!==GAME_ID||receipt.kind!=='GAMBLE'||receipt.roundId!==body.roundId||receipt.roundToken!==body.roundToken||receipt.choice!==body.choice||receipt.attempt!==body.expectedAttempt||receipt.stake!==body.expectedStake||pins.some(key=>receipt[key]!==body[key]))fail('STORED_ACTION_INTEGRITY_MISMATCH');
        const wallet=receipt.walletReceipt,stake=cents(receipt.stake),payout=cents(receipt.payout);
        if(!['RED','BLACK'].includes(receipt.cardColor)||receipt.won!==(receipt.cardColor===receipt.choice)||payout!==(receipt.won?stake*2n:0n)||
          !wallet||wallet.chargedStake!==receipt.stake||wallet.finalWin!==receipt.payout||wallet.balanceAfter!==receipt.balanceAfter||
          cents(wallet.balanceBefore)-stake+payout!==cents(wallet.balanceAfter))fail('STORED_ACTION_INTEGRITY_MISMATCH');
        return receipt;
      }
      if((await client.query(SQL.spinCollision,[userId,body.roundToken])).rowCount)fail('IDEMPOTENCY_PARAMETER_CONFLICT',409);
      if(body.replayOnly===true)fail('ROUND_NOT_FOUND',404);
      if(!x2Enabled())fail('M40_GAMBLE_RELEASE_NOT_ENABLED');
      requirePins(body);
      const rows=await client.query(SQL.parent,[body.roundId,userId]);if(rows.rowCount!==1)fail('ROUND_NOT_FOUND',404);
      const parent=rows.rows[0];validateParent(parent);
      await d.assertNoActive(client,userId);
      if(now()-new Date(parent.created_at).getTime()>600000||!await isLatest(client,userId,body.roundId))fail('GAMBLE_EXPIRED',409);
      const {attempt,stake}=await gamblePosition(client,parent);
      if(attempt!==body.expectedAttempt||cash(stake)!==body.expectedStake)fail('GAMBLE_STATE_CHANGED',409);
      if(attempt>5)fail('GAMBLE_LIMIT',409);
      if(stake<=0n)fail('NO_GAMBLE_WINNINGS',409);
      if(stake>50000n)fail('GAMBLE_STAKE_LIMIT',409);
      const [before,reserve]=await balances(client,userId,houseId);
      if(before<stake)fail('INSUFFICIENT_FUNDS',402);
      if(reserve<stake*2n)fail('HOUSE_RESERVE_INSUFFICIENT');
      await d.assertPlayerCapacity(client,userId,before,stake,stake*2n);
      const selection=colorIndex(2);if(selection!==0&&selection!==1)fail('M40_ENTROPY_OUT_OF_RANGE');
      const cardColor=selection===0?'RED':'BLACK',won=cardColor===body.choice,payout=won?stake*2n:0n,actionId=nextId();
      if(!uuid.test(actionId))fail('M40_ACTION_ID_INVALID');
      await d.move(client,userId,actionId,GAME_ID,'GAMBLE_BET',stake,userId,houseId);
      fixture?.fault?.('after_gamble_debit');
      if(payout)await d.move(client,userId,actionId,GAME_ID,'GAMBLE_WIN',payout,houseId,userId);
      const [after,houseAfter]=await balances(client,userId,houseId);
      if(houseAfter!==reserve+stake-payout)fail('EXISTING_LEDGER_SETTLEMENT_MISMATCH');
      const receipt={kind:'GAMBLE',gameId:GAME_ID,currency:'ETB',actionId,roundId:body.roundId,roundToken:body.roundToken,
        choice:body.choice,cardColor,won,stake:cash(stake),payout:cash(payout),attempt,maxAttempts:5,maxStake:'500.00',
        balanceAfter:cash(after),walletReceipt:walletReceipt(before,stake,payout,after),...IDENTITY,
        providerPrivateRngVerified:false,modelKind:'independent_operator_probability_model'};
      await client.query(SQL.recordAction,[actionId,body.roundId,userId,'GAMBLE',body.roundToken,fingerprint,attempt,JSON.stringify(receipt)]);
      fixture?.fault?.('before_gamble_commit');
      return receipt;
    }));
  }
  async function state(request){
    const account=await authenticate(request),{userId,sessionGuard}=account;
    return lockedTransaction(request,userId,async(client,houseId)=>{
      const [balance,reserve]=await balances(client,userId,houseId),active=await d.activeRound(client,userId);
      const rows=await client.query(SQL.latest,[userId,GAME_ID]),parent=rows.rows[0];let gambleState=null,lastGamble=null;
      if(parent){
        const position=await gamblePosition(client,parent);lastGamble=position.lastResult;let reason=null;
        if(!x2Enabled())reason='M40_GAMBLE_RELEASE_NOT_ENABLED';
        else if(active)reason='FINISH_ACTIVE_ROUND:'+active.gameId;
        else if(position.attempt>5)reason='GAMBLE_LIMIT';
        else if(position.stake<=0n)reason='NO_GAMBLE_WINNINGS';
        else if(position.stake>50000n)reason='GAMBLE_STAKE_LIMIT';
        else if(now()-new Date(parent.created_at).getTime()>600000||!await isLatest(client,userId,parent.round_id))reason='GAMBLE_EXPIRED';
        else if(balance<position.stake)reason='INSUFFICIENT_FUNDS';
        else if(reserve<position.stake*2n)reason='HOUSE_RESERVE_INSUFFICIENT';
        else try{await d.assertPlayerCapacity(client,userId,balance,position.stake,position.stake*2n);}catch(error){if(error.code==='ACCOUNT_BALANCE_LIMIT')reason=error.code;else throw error;}
        gambleState={available:reason===null,reason,expectedAttempt:position.attempt,expectedStake:cash(position.stake),maxAttempts:5,maxStake:'500.00'};
      }
      return {authenticated:true,currency:'ETB',balance:cash(balance),sessionGuard,gameId:GAME_ID,...IDENTITY,
        freeSpinsRemaining:0,bet:null,game:publicModel(),blockedByActiveGame:active?.gameId??null,
        availableBetLevels:MODEL.betLevels.filter(bet=>cents(bet)<=balance&&cents(bet)*2500n<=reserve),
        round:parent?{result:parent.result_json,createdAt:parent.created_at,lastGamble,gamble:gambleState}:null};
    });
  }
  async function handle(request,{path:normalized,body}={}){
    const pathname=normalized??new URL(request.url).pathname.replace(/^\/api\/slots(?=\/|$)/,'/api');
    if(request.method==='GET'&&pathname==='/api/games/'+GAME_ID)return new Response(JSON.stringify(publicModel()),{headers:{'content-type':'application/json','cache-control':'no-store'}});
    if(request.method==='GET'&&pathname==='/api/state/'+GAME_ID)return new Response(JSON.stringify(await state(request)),{headers:{'content-type':'application/json','cache-control':'no-store'}});
    if(request.method!=='POST'||!['/api/spin','/api/gamble'].includes(pathname))return null;
    // When mounted inside fetchHandler, pass its already bounded/parsed body.
    if(body===undefined)return null;
    if(body?.gameId!==GAME_ID)return null;
    if(request.headers.get('origin')!==origin)fail('INVALID_ORIGIN',403);
    if(!request.headers.get('content-type')?.includes('application/json'))fail('JSON_REQUIRED',415);
    const result=pathname==='/api/spin'?await spin(request,body):await gamble(request,body);
    return new Response(JSON.stringify(result),{headers:{'content-type':'application/json','cache-control':'no-store'}});
  }
  return Object.freeze({handles:id=>id===GAME_ID,publicModel,publicGames,state,spin,gamble,handle,
    releaseInfo:()=>({gameId:GAME_ID,...IDENTITY,enabled:enabled(),gambleEnabled:x2Enabled(),providerPrivateRngVerified:false,existingLedger:'sw_rebuild.ledger',settlement:'atomic_pr25_settled_credit'})});
}
