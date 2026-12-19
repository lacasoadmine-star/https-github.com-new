// Bounded, read-only classification of a rejected signed balance callback.
// Never logs an identity, cookie, token, balance, raw payload or SQL error.
export const BALANCE_SCOPE_SQL=`SELECT p.state,p.expires<=$3 AS expired,
 CASE WHEN $4::text IS NULL THEN NULL ELSE p.game_id=$4 END AS game_matches,
 EXISTS(SELECT 1 FROM sw_rebuild.sessions s JOIN sw_rebuild.users u ON u.id=s.user_id
 WHERE (s.token=p.auth_hash OR encode(sha256(convert_to(s.token,'UTF8')),'hex')=p.auth_hash)
 AND s.user_id=p.user_id AND s.expires>$3
 AND u.role='player' AND u.status='active') AS canonical_active
 FROM sw_csa.play_sessions p WHERE p.account_id=$1 AND p.currency='ETB'
 AND (p.provider_player_id=$2 OR (p.player_id=$2 AND p.state='active'))
 ORDER BY (p.provider_player_id=$2) DESC,
          (p.game_id=$4) DESC NULLS LAST,p.expires DESC,p.game_id LIMIT 1`;
export function createBalanceDiagnostics({pool,accountId,now=Date.now,log=event=>console.info(JSON.stringify(event))}){
 const nextSample=new Map(),nextLog=new Map();
 return async(response,message)=>{
  const at=now(),type=message?.type;
  if(!['balance','debit','credit'].includes(type)||message.currency!=='ETB'||typeof message.player_id!=='string'||at<(nextSample.get(type)||0)||at<(nextLog.get(type)||0))return;
  nextSample.set(type,at+5000);
  const event=type==='balance'?'csa_rejected_balance_scope':'csa_rejected_movement_scope';
  const extra=type==='balance'?{}:{callbackType:type};
  try{
   const body=await response.clone().json();if(body?.status!=='ERROR')return;
   nextLog.set(type,at+60000);
   const result=await pool.query({text:BALANCE_SCOPE_SQL,values:[accountId,message.player_id,at,typeof message.game_id==='string'?message.game_id:null],query_timeout:750});
   const row=result.rows[0];
   log({event,...extra,state:['pending','active','ended'].includes(row?.state)?row.state:'unmapped',leaseExpired:typeof row?.expired==='boolean'?row.expired:null,nativeSessionActive:row?.canonical_active===true,...(message.game_id!==undefined?{gameMatches:typeof row?.game_matches==='boolean'?row.game_matches:null}:{}),financialWrites:0});
  }catch{nextLog.set(type,at+60000);log({event,...extra,unavailable:true,financialWrites:0});}
 };
}
