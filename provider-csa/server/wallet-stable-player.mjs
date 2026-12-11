import {createHash} from 'node:crypto';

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
  SELECT l.id,l.auth_hash,l.game_id,l.state,l.expires
  FROM sw_csa.play_sessions l
  WHERE l.account_id=p.account_id AND l.user_id=p.user_id
    AND l.player_id=p.player_id AND l.currency=p.currency AND l.state='active'
    AND ($4::text IS NULL OR l.game_id=$4)
 ) play ON true
 WHERE p.account_id=$1 AND p.player_id=$2 AND p.currency=$3
 FOR SHARE OF p,u`;

export const SETTLED_ROUND_GRANT_SQL = `
 SELECT DISTINCT play_session_id
 FROM sw_csa.transactions
 WHERE account_id=$1 AND player_id=$2 AND round_id=$3 AND game_id IS NOT DISTINCT FROM $4
   AND user_id=$5 AND currency=$6 AND movement_type='debit' AND amount_minor>0
   AND rollback=false AND result_status='OK' AND play_session_id IS NOT NULL
 LIMIT 2`;

function replaceOnce(source, before, after) {
  if (source.split(before).length !== 2) throw Error('CSA_STABLE_PLAYER_RUNTIME_DRIFT');
  return source.replace(before, () => after);
}

export function patchPrivateWallet(source) {
  if(createHash('sha256').update(source).digest('hex')!==privateWalletHash) {
    throw Error('CSA_STABLE_PLAYER_UNVERIFIED_RUNTIME');
  }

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
    'let journalPlayId=N?T.play_id:null;' +
    'if(stablePlayer&&(E.type!=="debit"||E.rollback))journalPlayId=null;' +
    'if(R||m("PLAYER_BLOCKED",403),E.type==="debit"');
  source = replaceOnce(source, 'SELECT user_id,player_id,currency,round_id,amount_minor,movement_type,rollback,result_status FROM sw_csa.transactions WHERE account_id=$1 AND transaction_id=$2',
    'SELECT user_id,player_id,currency,round_id,amount_minor,movement_type,rollback,result_status,play_session_id FROM sw_csa.transactions WHERE account_id=$1 AND transaction_id=$2');
  source = replaceOnce(source, ',E={...E,type:M.movement_type==="debit"?"credit":"debit"}}let v=BigInt(E.amount)',
    ';if(stablePlayer)journalPlayId=M.play_session_id;' +
    'E={...E,type:M.movement_type==="debit"?"credit":"debit"}}' +
    'else if(stablePlayer&&(E.type==="credit"||E.rollback)&&E.round_id){' +
    'const grant=await f.query('+JSON.stringify(SETTLED_ROUND_GRANT_SQL)+',[t,E.player_id,E.round_id,E.game_id,L,E.currency]);' +
    'if(grant.rowCount===1)journalPlayId=grant.rows[0].play_session_id;}' +
    'let v=BigInt(E.amount)');
  return replaceOnce(source, 'I,N?T.play_id:null]),{status:G,balance:J(j)}', 'I,journalPlayId]),{status:G,balance:J(j)}');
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
