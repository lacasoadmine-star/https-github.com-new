// One startup transaction: metadata and aggregate state only, READ ONLY.
// Never return accounts, credentials, identifiers, amounts or row payloads.
export async function auditPlaySchema(createPool,log=record=>console.info(JSON.stringify(record))){
 const pool=createPool();let client;
 try{
  client=await pool.connect();await client.query('BEGIN READ ONLY');await client.query("SET LOCAL statement_timeout='1500ms'");
  const result=await client.query("SELECT table_schema,table_name,column_name,data_type FROM information_schema.columns WHERE table_schema NOT IN ('pg_catalog','information_schema') AND table_name ~ '(play|session)' ORDER BY table_schema,table_name,ordinal_position LIMIT 250");
  log({event:'superwin_play_schema_audit',columns:result.rows});
  const tables=new Map();for(const row of result.rows){const key=row.table_schema+'.'+row.table_name;if(!tables.has(key))tables.set(key,[]);tables.get(key).push(row);}
  for(const [name,columns]of tables){
   const state=['status','state','phase'].find(key=>columns.some(c=>c.column_name===key));if(!state||!columns[0].table_name.includes('play'))continue;
   if(!/^[a-z_][a-z0-9_]*\.[a-z_][a-z0-9_]*$/.test(name))continue;
   const quoted=name.split('.').map(n=>'"'+n+'"').join('.');
   const counts=await client.query('SELECT "'+state+'"::text AS state,COUNT(*)::text AS count FROM '+quoted+' GROUP BY "'+state+'" ORDER BY "'+state+'" LIMIT 20');
   log({event:'superwin_play_state_audit',table:name,counts:counts.rows});
  }
 }catch{log({event:'superwin_play_schema_audit',unavailable:true});}
 finally{if(client){await client.query('ROLLBACK').catch(()=>{});client.release();}await pool.end();}
}
