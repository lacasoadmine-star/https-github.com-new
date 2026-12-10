// Startup metadata only. No session tokens, player IDs, contacts or balances.
// The existing private runtime remains authoritative for every request.
export async function auditPlaySchema(createPool,log=record=>console.info(JSON.stringify(record))){
 let pool,client;
 try{
  pool=createPool();client=await pool.connect();
  await client.query('BEGIN READ ONLY');
  await client.query("SET LOCAL statement_timeout='1500ms'");
  const result=await client.query("SELECT table_schema,table_name,column_name,data_type FROM information_schema.columns WHERE table_schema NOT IN ('pg_catalog','information_schema') AND table_name ~ '(play|session)' ORDER BY table_schema,table_name,ordinal_position LIMIT 250");
  log({event:'superwin_play_schema_audit',columns:result.rows.map(({table_schema,table_name,column_name,data_type})=>({table_schema,table_name,column_name,data_type}))});
  const constraints=await client.query("SELECT conname,pg_get_constraintdef(oid) AS definition FROM pg_constraint WHERE conrelid='sw_csa.play_sessions'::regclass ORDER BY conname");
  log({event:'superwin_play_constraints_audit',constraints:constraints.rows.map(({conname,definition})=>({conname,definition}))});
  const stats=await client.query("SELECT state::text,count(*)::text AS count,min(expires-floor(extract(epoch from clock_timestamp())*1000))::text AS min_remaining_ms,max(expires-floor(extract(epoch from clock_timestamp())*1000))::text AS max_remaining_ms FROM sw_csa.play_sessions GROUP BY state ORDER BY state LIMIT 20");
  log({event:'superwin_play_expiry_audit',states:stats.rows.map(({state,count,min_remaining_ms,max_remaining_ms})=>({state:/^[a-z_]{1,32}$/.test(state)?state:'unclassified',count,min_remaining_ms,max_remaining_ms}))});
  // Only count posted paid movements that tie the same Player, game, session
  // and ETB wallet to both the provider journal and the canonical ledger.
  const sample=await client.query(`WITH recent AS MATERIALIZED (
   SELECT account_id,transaction_id,user_id,game_id,round_id,play_session_id,movement_type,amount_minor,transfer_id,rollback
   FROM sw_csa.transactions WHERE currency='ETB' AND result_status='OK' AND amount_minor>0
   AND created_at>=now()-interval '15 minutes' ORDER BY created_at DESC LIMIT 256
  ), posted AS (
   SELECT t.*,p.game_id session_game FROM recent t JOIN sw_csa.play_sessions p
   ON p.id=t.play_session_id AND p.account_id=t.account_id AND p.user_id=t.user_id
   JOIN sw_rebuild.ledger l ON l.transfer_id=t.transfer_id AND l.wallet_id=t.user_id
   AND l.delta=CASE WHEN t.movement_type='debit' THEN -t.amount_minor ELSE t.amount_minor END
   WHERE t.round_id IS NOT NULL AND (t.game_id IS NULL OR t.game_id=p.game_id)
  ), rounds AS (
   SELECT account_id,user_id,play_session_id,session_game,round_id,
    count(*) FILTER(WHERE movement_type='debit' AND NOT rollback) d,
    count(*) FILTER(WHERE movement_type='credit' AND NOT rollback) c,
    count(*) FILTER(WHERE rollback) r FROM posted GROUP BY 1,2,3,4,5
  )
  SELECT coalesce(sum(d),0)::int debits,coalesce(sum(c),0)::int credits,coalesce(sum(r),0)::int reversals,
   count(*) FILTER(WHERE d>0 AND c>0 AND r=0)::int paired FROM rounds`);
  const {debits,credits,reversals,paired}=sample.rows[0]||{};
  if([debits,credits,reversals,paired].every(Number.isSafeInteger))
   log({event:'csa_posted_round_sample',debits,credits,reversals,paired,windowMinutes:15,maximumMovements:256});
 }catch{log({event:'superwin_play_schema_audit',unavailable:true});}
 finally{
  if(client){await client.query('ROLLBACK').catch(()=>{});client.release();}
  if(pool)await pool.end().catch(()=>{});
 }
}
