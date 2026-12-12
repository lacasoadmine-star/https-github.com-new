// Non-financial, online index preparation only. Activation is a separate,
// operator-controlled DROP INDEX CONCURRENTLY after compatible replicas drain.
export const PER_GAME_PLAY_INDEX='csa_one_active_game_v1';
export const LEGACY_PLAY_INDEX_SQL="CREATE UNIQUE INDEX IF NOT EXISTS csa_one_active_play ON sw_csa.play_sessions(account_id,user_id) WHERE state='active';";
export const CREATE_PER_GAME_INDEX_SQL="CREATE UNIQUE INDEX CONCURRENTLY csa_one_active_game_v1 ON sw_csa.play_sessions(account_id,user_id,game_id) WHERE state='active'";
export const DROP_LEGACY_PLAY_INDEX_SQL='DROP INDEX CONCURRENTLY sw_csa.csa_one_active_play';
export const PER_GAME_INDEX_VALID_EXPRESSION=`EXISTS (
 SELECT 1 FROM pg_catalog.pg_index i
 JOIN pg_catalog.pg_class idx ON idx.oid=i.indexrelid
 JOIN pg_catalog.pg_namespace ns ON ns.oid=idx.relnamespace
 JOIN pg_catalog.pg_am am ON am.oid=idx.relam
 WHERE ns.nspname='sw_csa' AND idx.relname='csa_one_active_game_v1'
 AND i.indrelid=pg_catalog.to_regclass('sw_csa.play_sessions')
 AND i.indisunique AND i.indisvalid AND i.indisready AND i.indislive
 AND NOT i.indisprimary AND NOT i.indisexclusion AND am.amname='btree'
 AND i.indnkeyatts=3 AND i.indnatts=3 AND i.indexprs IS NULL
 AND pg_catalog.pg_get_expr(i.indpred,i.indrelid)='(state = ''active''::text)'
 AND ARRAY(SELECT a.attname::text FROM unnest(i.indkey::smallint[]) WITH ORDINALITY k(attnum,ord)
   JOIN pg_catalog.pg_attribute a ON a.attrelid=i.indrelid AND a.attnum=k.attnum
   ORDER BY k.ord)=ARRAY['account_id','user_id','game_id']::text[]
)`;
export const PER_GAME_INDEX_STATUS_SQL=`SELECT
 pg_catalog.to_regclass('sw_csa.csa_one_active_play') IS NOT NULL AS legacy,
 pg_catalog.to_regclass('sw_csa.csa_one_active_game_v1') IS NOT NULL AS present,
 ${PER_GAME_INDEX_VALID_EXPRESSION} AS valid`;
export const PER_GAME_MODE_SQL=`SELECT
 pg_catalog.to_regclass('sw_csa.csa_one_active_play') IS NOT NULL AS legacy,
 (pg_catalog.to_regclass('sw_csa.csa_one_active_play') IS NULL AND ${PER_GAME_INDEX_VALID_EXPRESSION}) AS ready`;
const preparationLock="SELECT pg_catalog.pg_try_advisory_lock(pg_catalog.hashtextextended('superwin:csa:per-game-index:v1',0)) AS locked";
const releaseLock="SELECT pg_catalog.pg_advisory_unlock(pg_catalog.hashtextextended('superwin:csa:per-game-index:v1',0))";

export async function prepareMultiGameIndex(createPool,log=record=>console.info(JSON.stringify(record))){
 let pool,client,locked=false;
 const emit=record=>{try{log(record);}catch{}};
 const inspect=async()=>{
  const result=await client.query(PER_GAME_INDEX_STATUS_SQL);
  if(result.rowCount!==1)throw Object.assign(Error('INDEX_STATUS_SHAPE'),{preparationCode:'INDEX_STATUS_SHAPE'});
  return result.rows[0];
 };
 try{
  pool=createPool();client=await pool.connect();
  await client.query("SET statement_timeout='60000ms'; SET lock_timeout='5000ms'");
  let state=await inspect();
  if(state.present){
   if(!state.valid)throw Object.assign(Error('EXISTING_INDEX_MISMATCH'),{preparationCode:'EXISTING_INDEX_MISMATCH'});
   emit({event:'csa_per_game_index_prepared',alreadyPresent:true,legacyIndexPresent:state.legacy,activationPerformed:false,financialWrites:0});return;
  }
  if(!state.legacy)throw Object.assign(Error('LEGACY_INDEX_MISSING'),{preparationCode:'LEGACY_INDEX_MISSING'});
  locked=(await client.query(preparationLock)).rows[0]?.locked===true;
  if(!locked){emit({event:'csa_per_game_index_preparation_pending',reason:'ANOTHER_PREPARER',activationPerformed:false,financialWrites:0});return;}
  state=await inspect();
  if(state.present&&!state.valid)throw Object.assign(Error('EXISTING_INDEX_MISMATCH'),{preparationCode:'EXISTING_INDEX_MISMATCH'});
  if(!state.present){
   if(!state.legacy)throw Object.assign(Error('LEGACY_INDEX_MISSING'),{preparationCode:'LEGACY_INDEX_MISSING'});
   // Deliberately outside a transaction. No table/row/financial trigger change.
   await client.query(CREATE_PER_GAME_INDEX_SQL);
  }
  state=await inspect();
  if(!state.valid)throw Object.assign(Error('PREPARED_INDEX_INVALID'),{preparationCode:'PREPARED_INDEX_INVALID'});
  emit({event:'csa_per_game_index_prepared',alreadyPresent:false,legacyIndexPresent:state.legacy,activationPerformed:false,financialWrites:0});
 }catch(error){
  emit({event:'csa_per_game_index_preparation_failed',code:error.preparationCode||(/^[A-Z0-9]{5}$/.test(error.code||'')?error.code:'UNAVAILABLE'),activationPerformed:false,financialWrites:0});
 }finally{
  if(locked&&client)await client.query(releaseLock).catch(()=>{});
  client?.release();if(pool)await pool.end().catch(()=>{});
 }
}
