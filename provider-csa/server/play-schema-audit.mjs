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
 }catch{log({event:'superwin_play_schema_audit',unavailable:true});}
 finally{
  if(client){await client.query('ROLLBACK').catch(()=>{});client.release();}
  if(pool)await pool.end().catch(()=>{});
 }
}
