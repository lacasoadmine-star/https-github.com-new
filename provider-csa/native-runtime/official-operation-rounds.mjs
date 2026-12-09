// Read-only report integration. The existing native visibility expression and
// permission values are supplied by its already-authenticated operations route.
// Provider callbacks remain the sole authority for official monetary outcomes.
export async function readOfficialOperationRounds(db,visibility,flags){
 return db.transaction(async c=>{
  await c.query('SET TRANSACTION READ ONLY');await c.query("SET LOCAL statement_timeout='2000ms'");
  const native=(await c.query('SELECT r.*,u.username,u.public_id FROM rounds r JOIN users u ON u.id=r.user_id WHERE '+visibility+' ORDER BY r.created_at DESC LIMIT 200',flags)).rows;
  if(!(await c.query("SELECT to_regclass('sw_csa.transactions') IS NOT NULL ready")).rows[0].ready)return native;
  const accounts=(await c.query('SELECT DISTINCT account_id FROM sw_csa.players LIMIT 2')).rows;
  if(!accounts.length)return native;
  if(accounts.length!==1)throw Object.assign(Error('Official report account could not be selected'),{status:503});
  const rows=(await c.query(`WITH visible AS MATERIALIZED (
   SELECT u.id,u.username,u.public_id FROM users u WHERE ${visibility}
  ), latest AS MATERIALIZED (
   SELECT t.*,coalesce(t.game_id,p.game_id) AS report_game_id
   FROM sw_csa.transactions t JOIN visible u ON u.id=t.user_id
   LEFT JOIN sw_csa.play_sessions p ON p.id=t.play_session_id AND p.account_id=t.account_id AND p.user_id=t.user_id
   WHERE t.account_id=$5 AND t.currency='ETB' AND t.result_status='OK'
    AND t.round_id IS NOT NULL
    AND t.created_at>=now()-interval '31 days'
   ORDER BY t.created_at DESC,t.transaction_id DESC LIMIT 2000
  ), recent AS MATERIALIZED (
   SELECT t.user_id,t.player_id,t.report_game_id AS game_id,t.round_id,max(t.created_at) AS latest
   FROM latest t
   GROUP BY t.user_id,t.player_id,t.report_game_id,t.round_id
   ORDER BY max(t.created_at) DESC,t.user_id,t.report_game_id,t.round_id LIMIT 200
  ) SELECT 'csa:'||encode(sha256(convert_to(jsonb_build_array($5,r.user_id,r.player_id,r.game_id,r.round_id)::text,'UTF8')),'hex') AS id,
   r.user_id,u.username,u.public_id::text,coalesce(r.game_id,'Provider game') AS game,'casino' AS product,
   r.game_id,r.round_id,'CasinoSoftwareAggregator' AS provider,'observed' AS status,
   false AS final_outcome_known,
   sum(CASE WHEN t.movement_type='debit' AND NOT t.rollback THEN t.amount_minor
    WHEN t.movement_type='credit' AND t.rollback THEN -t.amount_minor ELSE 0 END)::text AS bet,
   sum(CASE WHEN t.movement_type='credit' AND NOT t.rollback THEN t.amount_minor
    WHEN t.movement_type='debit' AND t.rollback THEN -t.amount_minor ELSE 0 END)::text AS payout,
   min(t.created_at) AS created_at,max(t.created_at) AS updated_at,count(*)::int AS movement_count
   FROM recent r JOIN visible u ON u.id=r.user_id
   JOIN sw_csa.transactions t ON t.account_id=$5 AND t.player_id=r.player_id
    AND t.user_id=r.user_id AND t.round_id=r.round_id
    AND t.currency='ETB' AND t.result_status='OK'
   LEFT JOIN sw_csa.play_sessions p ON p.id=t.play_session_id AND p.account_id=t.account_id AND p.user_id=t.user_id
   WHERE coalesce(t.game_id,p.game_id) IS NOT DISTINCT FROM r.game_id
   GROUP BY r.user_id,r.player_id,r.game_id,r.round_id,u.username,u.public_id
   ORDER BY max(t.created_at) DESC,r.user_id,r.game_id,r.round_id LIMIT 200`,[...flags,accounts[0].account_id])).rows;
  // Native IDs and provider IDs have separate namespaces. Same Round IDs from
  // different Players or games never merge. No transaction is re-applied here.
  return [...native,...rows].sort((a,b)=>Date.parse(b.updated_at||b.created_at)-Date.parse(a.updated_at||a.created_at)).slice(0,200);
 });
}
export async function auditOfficialOperationRounds(db,visibility,log=event=>console.info(JSON.stringify(event))){
 try{
  const present=(await db.query("SELECT to_regclass('sw_csa.transactions') IS NOT NULL ready")).rows[0].ready;
  if(!present){log({event:'official_provider_report_ready',schemaPresent:false,readOnly:true,financialWrites:0});return;}
  const began=Date.now(),rows=await readOfficialOperationRounds(db,visibility,[true,'',false,false]);
  log({event:'official_provider_report_ready',schemaPresent:true,rows:rows.length,providerRows:rows.filter(r=>r.provider==='CasinoSoftwareAggregator').length,elapsedMs:Date.now()-began,readOnly:true,financialWrites:0});
 }catch(error){log({event:'official_provider_report_unavailable',code:/^[A-Z0-9]{5}$/.test(error?.code||'')?error.code:'UNAVAILABLE',readOnly:true,financialWrites:0});}
}
export function repairOfficialOperationRounds(source){
 const before='rounds:await M(t,"SELECT r.*,u.username FROM rounds r JOIN users u ON u.id=r.user_id WHERE "+f+" ORDER BY r.created_at DESC LIMIT 200",[m,l.id,h.non_direct_players,h.non_direct_agents])';
 const boot='var ps=!1;setInterval';
 if(source.split(before).length!==2||source.split(boot).length!==2||source.includes('function swReadOfficialOperationRounds('))throw Error('OFFICIAL_OPERATIONS_SOURCE_DRIFT');
 return readOfficialOperationRounds.toString().replace('readOfficialOperationRounds(','swReadOfficialOperationRounds(')+'\n'+auditOfficialOperationRounds.toString().replaceAll('auditOfficialOperationRounds','swAuditOfficialOperationRounds').replaceAll('readOfficialOperationRounds','swReadOfficialOperationRounds')+'\n'+source.replace(before,'rounds:await swReadOfficialOperationRounds(t,f,[m,l.id,h.non_direct_players,h.non_direct_agents])').replace(boot,'void swAuditOfficialOperationRounds(ne,ee);'+boot);
}
