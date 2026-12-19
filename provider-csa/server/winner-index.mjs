// Additive, non-blocking migration. Never take a callback or a report connection.
export const paidRoundIndex = `CREATE INDEX CONCURRENTLY IF NOT EXISTS csa_paid_rounds_v1
 ON sw_csa.transactions (account_id,user_id,game_id,round_id,created_at)
 INCLUDE (amount_minor)
 WHERE currency='ETB' AND movement_type='credit' AND result_status='OK'
 AND NOT rollback AND amount_minor>0 AND game_id IS NOT NULL AND round_id IS NOT NULL`;
export async function preparePaidRounds(createPool,log=record=>console.info(JSON.stringify(record))){
 const pool=createPool();let client;
 try{
  client=await pool.connect();
  await client.query("SET application_name='sw_paid_rounds_index'; SET max_parallel_maintenance_workers=0; SET statement_timeout='8min'; SET lock_timeout='10s'");
  const lock=await client.query("SELECT pg_try_advisory_lock(hashtextextended('sw_csa.csa_paid_rounds_v1',0)) AS held");
  if(!lock.rows[0].held)return;
  const state=async()=> (await client.query(`SELECT i.indisvalid AND i.indisready AS valid
   FROM pg_catalog.pg_index i WHERE i.indexrelid=to_regclass('sw_csa.csa_paid_rounds_v1')
   AND i.indrelid='sw_csa.transactions'::regclass`)).rows[0];
  if(!await state())await client.query(paidRoundIndex);
  log({event:'csa_paid_rounds_index',valid:(await state())?.valid===true});
 }catch(e){log({event:'csa_paid_rounds_index_deferred',code:/^[A-Z0-9]{5}$/.test(e.code)?e.code:'UNKNOWN'});}
 finally{client?.release(true);await pool.end().catch(()=>{});}
}
