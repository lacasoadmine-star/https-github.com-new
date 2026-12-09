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
 }catch{log({event:'superwin_play_schema_audit',unavailable:true});}
 finally{
  if(client){await client.query('ROLLBACK').catch(()=>{});client.release();}
  if(pool)await pool.end().catch(()=>{});
 }
}
