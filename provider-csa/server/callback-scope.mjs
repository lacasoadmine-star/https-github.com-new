// Provider account callbacks normally carry a stable player id and game,
// without a browser session UUID. Never ignore an explicit session claim.
// A mismatched or ambiguous reference cannot select a different active grant.
// Keep explicit session checks aligned with the same signed standalone
// awards accepted by the inbox and the wallet's swBoundGrant.
export const standaloneAward=reason=>['free_spin','free_spins','jackpot','bonus'].includes(reason);
const declaredScope=`SELECT 1 FROM sw_csa.play_sessions g
 JOIN sw_csa.players p USING(account_id,player_id,user_id,currency)
 WHERE g.account_id=$1 AND (g.player_id=$2 OR g.provider_player_id=$2)
 AND g.currency='ETB' AND g.game_id=$3 AND g.id=$4::uuid
 AND (
   ($5 IN ('balance','debit') AND g.state='active' AND g.expires>$6::bigint AND EXISTS (
     SELECT 1 FROM sw_rebuild.sessions s WHERE s.user_id=g.user_id AND s.expires>$6::bigint
     AND (s.token=g.auth_hash OR encode(sha256(convert_to(s.token,'UTF8')),'hex')=g.auth_hash)
   ))
   OR ($5<>'balance' AND EXISTS (
     SELECT 1 FROM sw_csa.transactions d WHERE d.account_id=g.account_id AND d.currency=g.currency
     AND d.user_id=g.user_id AND d.play_session_id=g.id AND d.player_id=$2
     AND d.game_id=g.game_id AND d.round_id=$7 AND (d.transaction_id=$8 OR
      ($5 IN ('credit','rollback') AND d.movement_type='debit' AND NOT d.rollback AND d.result_status='OK'))
   ))
   OR ($5='credit' AND $9::boolean AND g.state='active' AND g.expires>$6::bigint)
 ) LIMIT 1`;
export async function verifyDeclaredScope(pool,account,payload,now){
 const uuid=payload.play_session_id??payload.session_id;
 if(typeof uuid!=='string'||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(uuid)||
   payload.play_session_id!=null&&payload.session_id!=null&&payload.session_id!==payload.play_session_id||
   typeof payload.game_id!=='string'||!payload.game_id||
   payload.type!=='balance'&&!payload.round_id)return false;
 try{
  const result=await pool.query({text:declaredScope,values:[account,payload.player_id,payload.game_id,uuid,
   payload.rollback?'rollback':payload.type,now,payload.round_id??null,payload.transaction_id??null,
   standaloneAward(payload.reason)],query_timeout:450});
  return result.rowCount===1;
 }catch{return false;}
}

// An aggregate-only check of the live schema and recent account bindings.
// Never mutate or expose a past receipt.
export async function auditRoundScope(createPool,account,log=e=>console.info(JSON.stringify(e))){
 const pool=createPool();let c;
 try{
  c=await pool.connect();
  await c.query("SET default_transaction_read_only=on; SET statement_timeout='2s'; SET lock_timeout='150ms'; SET jit=off");
  const checks=(await c.query(`SELECT pg_get_expr(conbin,conrelid) AS guard FROM pg_constraint
   WHERE conrelid='sw_rebuild.wallets'::regclass AND contype='c' AND convalidated`)).rows;
  const bindings=await c.query(`WITH t AS MATERIALIZED (
   SELECT account_id,user_id,player_id,game_id,round_id,currency,play_session_id,movement_type FROM sw_csa.transactions
   WHERE account_id=$1 AND currency='ETB' AND result_status='OK' AND NOT rollback AND amount_minor>0
   ORDER BY created_at DESC LIMIT 5000)
   SELECT movement_type AS kind,count(*)::int AS checked,
   count(*) FILTER(WHERE t.game_id IS NULL OR t.round_id IS NULL)::int AS missing_scope,
   count(*) FILTER(WHERE play_session_id IS NULL)::int AS unlinked,
   count(*) FILTER(WHERE play_session_id IS NOT NULL AND g.id IS NULL)::int AS conflicting
   FROM t LEFT JOIN sw_csa.play_sessions g ON g.id=t.play_session_id AND g.game_id=t.game_id
   AND g.account_id=t.account_id AND g.currency=t.currency AND g.user_id=t.user_id
   AND (g.player_id=t.player_id OR g.provider_player_id=t.player_id) GROUP BY movement_type`,[account]);
  log({event:'csa_round_scope_audit',nonnegative:checks.some(r=>/balance\s*>=\s*'?0\b/i.test(r.guard)),bindings:bindings.rows});
 }catch(e){log({event:'csa_round_scope_audit_deferred',code:/^[A-Z0-9]{5}$/.test(e.code)?e.code:'OTHER'});}
 finally{c?.release(true);await pool.end().catch(()=>{});}
}
