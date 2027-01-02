import {createHash} from 'node:crypto';
import {PER_GAME_MODE_SQL} from './per-game-play-index.mjs';

const privateWalletHash = '52d1cf196dd60ce86208738155c153028e60ab81f18c96d91cb24c8688babaed';

// Provider signatures authorize wallet callbacks against the durable account.
// A matching browser grant supplies attribution when it is still active.
// Read that optional attribution from the committed snapshot. Locking it for
// the entire financial transaction blocks heartbeat/open/end, and those browser
// operations can in turn block callbacks. The authoritative Player and account
// rows remain SHARE locked below, including suspension and mapping changes.
export const STABLE_PLAYER_SCOPE_SQL = `
 SELECT p.user_id,p.enabled,u.role,u.status,p.player_id,
        play.id AS play_id,play.auth_hash,play.game_id,play.state,play.expires
 FROM sw_csa.players p
 JOIN sw_rebuild.users u ON u.id=p.user_id
 LEFT JOIN LATERAL (
  WITH candidates AS MATERIALIZED (
   SELECT l.id,l.auth_hash,l.game_id,l.state,l.expires
   FROM sw_csa.play_sessions l
   WHERE l.account_id=p.account_id AND l.user_id=p.user_id
     AND l.player_id=p.player_id AND l.currency=p.currency AND l.state='active'
     AND ($4::text IS NULL OR l.game_id=$4)
   LIMIT 2
  ) SELECT * FROM candidates WHERE (SELECT count(*) FROM candidates)=1
 ) play ON true
 WHERE p.account_id=$1 AND p.player_id=$2 AND p.currency=$3
 FOR SHARE OF p,u`;

export const SETTLED_ROUND_GRANT_SQL = `
 SELECT DISTINCT d.play_session_id
 FROM sw_csa.transactions d JOIN sw_csa.play_sessions p
 ON p.id=d.play_session_id AND p.account_id=d.account_id AND p.user_id=d.user_id
 AND p.player_id=d.player_id AND p.currency=d.currency AND p.game_id=d.game_id
 WHERE d.account_id=$1 AND d.player_id=$2 AND d.round_id=$3 AND d.game_id=$4
   AND d.user_id=$5 AND d.currency=$6 AND d.movement_type='debit' AND d.amount_minor>=0
   AND NOT d.rollback AND d.result_status='OK' AND d.play_session_id IS NOT NULL
 LIMIT 2`;

// The account and game predicates are checked in the same transaction as
// the journal. A regular payout can arrive after a game change. Only a
// confirmed debit (including a zero-price spin) supplies its original session. A documented standalone
// prize can instead use its own current grant when it has no paid wager.
export function swBoundGrant(message,player,recorded,ambiguous=false,now=Date.now()){
 if(!message.game_id||!message.round_id||ambiguous)return null;
 if(recorded)return recorded;
 if(message.rollback)return null;
 const standalone=message.type==='credit'&&['free_spin','free_spins','jackpot','bonus'].includes(message.reason);
 if(message.type!=='debit'&&!standalone)return null;
 return player.play_id&&player.state==='active'&&player.game_id===message.game_id&&
   Number(player.expires)>now?player.play_id:null;
}

function replaceOnce(source, before, after) {
  if (source.split(before).length !== 2) throw Error('CSA_STABLE_PLAYER_RUNTIME_DRIFT');
  return source.replace(before, () => after);
}

export function perGamePlayRuntimeSource(){
 return `async function swPerGamePlayMode(client){
  const result=await client.query(${JSON.stringify(PER_GAME_MODE_SQL)});
  const row=result.rows[0];
  if(result.rowCount!==1||!row||(!row.ready&&!row.legacy))m("PLAY_SESSION_UNAVAILABLE",503);
  return row.ready===true;
 }
 async function swEndPendingGame(client,account,user,game){
  const ready=await swPerGamePlayMode(client);
  return client.query(ready?"UPDATE sw_csa.play_sessions SET state='ended' WHERE account_id=$1 AND user_id=$2 AND state='pending' AND game_id=$3":"UPDATE sw_csa.play_sessions SET state='ended' WHERE account_id=$1 AND user_id=$2 AND state='pending'",ready?[account,user,game]:[account,user]);
 }
 async function swEndActiveGame(client,account,user,id,game){
  const ready=await swPerGamePlayMode(client);
  return client.query(ready?"UPDATE sw_csa.play_sessions SET state='ended' WHERE account_id=$1 AND user_id=$2 AND id<>$3 AND state='active' AND game_id=$4":"UPDATE sw_csa.play_sessions SET state='ended' WHERE account_id=$1 AND user_id=$2 AND id<>$3 AND state='active'",ready?[account,user,id,game]:[account,user,id]);
 }\n`;
}

export function playSessionDiagnosticsRuntimeSource(){
 return `const swPlayGuardLogTimes=new Map();
 function swObservePlayGuard(action,reason){
  try{
   if(!["open","heartbeat","end"].includes(action)||!["SCOPED_MISSING","LEASE_EXPIRED","STATE_ENDED","STATE_PENDING","STATE_ACTIVE","STATE_OTHER"].includes(reason))return;
   const at=Date.now(),key=action+":"+reason;
   if(at<(swPlayGuardLogTimes.get(key)||0))return;
   swPlayGuardLogTimes.set(key,at+60000);
   console.warn(JSON.stringify({event:"csa_play_guard_refused",action,reason,financialWrites:0}));
  }catch{}
 }\n`;
}

export function patchPrivateWallet(source) {
  if(createHash('sha256').update(source).digest('hex')!==privateWalletHash) {
    throw Error('CSA_STABLE_PLAYER_UNVERIFIED_RUNTIME');
  }

  // Preserve the original single-active behavior until an operator has built
  // the exact replacement index and separately removed the legacy index.
  source=replaceOnce(source,'await _.query("UPDATE sw_csa.play_sessions SET state=\'ended\' WHERE account_id=$1 AND user_id=$2 AND state=\'pending\'",[e,y])','await swEndPendingGame(_,e,y,s.game_id)');
  source=replaceOnce(source,'o==="open"&&await _.query("UPDATE sw_csa.play_sessions SET state=\'ended\' WHERE account_id=$1 AND user_id=$2 AND id<>$3 AND state=\'active\'",[e,y,I.id])','o==="open"&&await swEndActiveGame(_,e,y,I.id,I.game_id)');
  // The existing trigger can extend the stored lease beyond the proposed
  // one-minute value. Return that actual authorized expiry to the browser.
  source=replaceOnce(source,'if(await _.query("UPDATE sw_csa.play_sessions SET state=\'active\',expires=$2 WHERE id=$1",[I.id,E]),o==="heartbeat")','if(E=Number((await _.query("UPDATE sw_csa.play_sessions SET state=\'active\',expires=$2 WHERE id=$1 RETURNING expires",[I.id,E])).rows[0].expires),o==="heartbeat")');
  // Observe only the two original browser guards, from their already-loaded
  // row/action. No query, grant transition, response or financial rule changes.
  source=replaceOnce(source,'g.rowCount!==1&&m("PLAY_SESSION_EXPIRED",410);','g.rowCount!==1&&(swObservePlayGuard(o,"SCOPED_MISSING"),m("PLAY_SESSION_EXPIRED",410));');
  source=replaceOnce(source,'(Number(I.expires)<=l||I.state!==(o==="open"?"pending":"active"))&&m("PLAY_SESSION_EXPIRED",410)',
   '(Number(I.expires)<=l||I.state!==(o==="open"?"pending":"active"))&&(swObservePlayGuard(o,Number(I.expires)<=l?"LEASE_EXPIRED":I.state==="ended"?"STATE_ENDED":I.state==="pending"?"STATE_PENDING":I.state==="active"?"STATE_ACTIVE":"STATE_OTHER"),m("PLAY_SESSION_EXPIRED",410))');

  const originalLookup = 'let N=E.player_id.startsWith("nw_s_"),p=await f.query(N?Fr:z.mapping,[t,E.player_id,E.currency]);';
  const scopedLookup = 'const stablePlayer=/^zplay_[a-f0-9]{48}$/.test(E.player_id);' +
    'let N=stablePlayer||E.player_id.startsWith("nw_s_"),p=await f.query(stablePlayer?' +
    JSON.stringify(STABLE_PLAYER_SCOPE_SQL) + ':N?Fr:z.mapping,stablePlayer?[t,E.player_id,E.currency,E.game_id]:[t,E.player_id,E.currency]);';
  source = replaceOnce(source, originalLookup, scopedLookup);

  // CSA callbacks contain a Player ID, never our one-use browser grant ID.
  // The original handler verifies HMAC, active account, amounts and receipts.
  source = replaceOnce(source, 'F=async()=>{if(!N){',
    'F=async()=>{if(stablePlayer)return;if(!N){');

  // Never attribute a late settlement to whichever game is active now. Old
  // aliases still carry their own grant and retain their original receipts.
  source = replaceOnce(source, 'if(R||m("PLAYER_BLOCKED",403),E.type==="debit"',
    'let journalPlayId=N&&!stablePlayer?T.play_id:null,swAmbiguousRound=false;' +
    'if(R||m("PLAYER_BLOCKED",403),E.type==="debit"');
  source = replaceOnce(source, 'SELECT user_id,player_id,currency,round_id,amount_minor,movement_type,rollback,result_status FROM sw_csa.transactions WHERE account_id=$1 AND transaction_id=$2',
    'SELECT user_id,player_id,currency,round_id,amount_minor,movement_type,rollback,result_status,game_id,play_session_id FROM sw_csa.transactions WHERE account_id=$1 AND transaction_id=$2');
  source = replaceOnce(source, ',E={...E,type:M.movement_type==="debit"?"credit":"debit"}}let v=BigInt(E.amount)',
    ';if(E.game_id!=null&&M.game_id!=null&&E.game_id!==M.game_id)m("ROLLBACK_REFERENCE_CONFLICT",409);' +
    'if(stablePlayer){journalPlayId=M.play_session_id;E={...E,game_id:E.game_id??M.game_id};}' +
    'E={...E,type:M.movement_type==="debit"?"credit":"debit"}}' +
    'else if(stablePlayer&&(E.type==="credit"||E.rollback)&&E.round_id){' +
    'const grant=await f.query('+JSON.stringify(SETTLED_ROUND_GRANT_SQL)+',[t,E.player_id,E.round_id,E.game_id,L,E.currency]);' +
    'swAmbiguousRound=grant.rowCount>1;if(grant.rowCount===1)journalPlayId=grant.rows[0].play_session_id;}' +
    'if(stablePlayer){journalPlayId=swBoundGrant(E,T,journalPlayId,swAmbiguousRound);' +
    'swAssertCreditGrant(journalPlayId,L,E);if(E.amount>0&&!journalPlayId)m("ROUND_SCOPE_MISMATCH",409);}' +
    // This branch follows replay, rollback and round validation and precedes the transfer.
    'swEnforceNewEtbStake(E,m);let v=BigInt(E.amount)');
  source=replaceOnce(source, 'I,N?T.play_id:null]),{status:G,balance:J(j)}', 'I,journalPlayId]),{status:G,balance:J(j)}');
  return 'import {enforceNewEtbStake as swEnforceNewEtbStake} from "./contract.mjs";\n'+
    'import {assertCreditGrant as swAssertCreditGrant} from "./credit-context.mjs";\n'+perGamePlayRuntimeSource()+playSessionDiagnosticsRuntimeSource()+swBoundGrant.toString()+'\n'+source;
}

let walletUrl;
export function initialize({target}) {
  walletUrl = target;
}

export async function load(url, context, nextLoad) {
  const original = await nextLoad(url, context);
  if(url!==walletUrl) return original;
  const source = typeof original.source==='string' ? original.source : Buffer.from(original.source).toString('utf8');
  return {...original,source:patchPrivateWallet(source)};
}
