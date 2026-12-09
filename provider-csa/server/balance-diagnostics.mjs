// Bounded, read-only classification of a rejected signed balance callback.
// Never logs an identity, cookie, token, balance, raw payload or SQL error.
export const BALANCE_SCOPE_SQL=`SELECT p.state,p.expires<=$3 AS expired,
 EXISTS(SELECT 1 FROM sw_rebuild.sessions s JOIN sw_rebuild.users u ON u.id=s.user_id
 WHERE (s.token=p.auth_hash OR encode(sha256(convert_to(s.token,'UTF8')),'hex')=p.auth_hash)
 AND s.user_id=p.user_id AND s.expires>$3
 AND u.role='player' AND u.status='active') AS canonical_active
 FROM sw_csa.play_sessions p WHERE p.account_id=$1 AND p.provider_player_id=$2 AND p.currency='ETB' LIMIT 1`;
export function createBalanceDiagnostics({pool,accountId,now=Date.now,log=event=>console.info(JSON.stringify(event))}){
 let next=0;
 return async(response,message)=>{
  const at=now();if(at<next||message?.type!=='balance'||message.currency!=='ETB'||typeof message.player_id!=='string')return;
  next=at+60000;
  try{
   const body=await response.clone().json();if(body?.status!=='ERROR')return;
   const result=await pool.query({text:BALANCE_SCOPE_SQL,values:[accountId,message.player_id,at],query_timeout:750});
   const row=result.rows[0];
   log({event:'csa_rejected_balance_scope',state:['pending','active','ended'].includes(row?.state)?row.state:'unmapped',leaseExpired:typeof row?.expired==='boolean'?row.expired:null,nativeSessionActive:row?.canonical_active===true,financialWrites:0});
  }catch{log({event:'csa_rejected_balance_scope',unavailable:true,financialWrites:0});}
 };
}
