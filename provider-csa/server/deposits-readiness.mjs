// Read-only metadata inspection. Column discovery never establishes race-free
// reference ownership and must never automatically enable financial credit.
export async function inspectDepositLedgerSurface(pool){
 const expected=['users','sessions','wallets','transfers','ledger','transfer_funding','audit','account_limits'];
 try{
  const response=await pool.query("SELECT table_name,column_name FROM information_schema.columns WHERE table_schema='sw_rebuild' AND table_name=ANY($1::text[]) ORDER BY table_name,ordinal_position",[expected.concat('deposits')]);
  const tables={};for(const row of response.rows){if(!expected.includes(row.table_name)&&row.table_name!=='deposits')continue;(tables[row.table_name]??=[]).push(row.column_name);}
  const references=(tables.deposits??[]).filter(name=>['reference','transaction_number','transaction_id','bank','method','status','user_id','transfer_id'].includes(name));
  return{canonical_tables_present:expected.every(name=>Array.isArray(tables[name])),historical_deposits_present:Array.isArray(tables.deposits),historical_reference_columns:references,ready:false,reason:'LEGACY_REFERENCE_GUARD_UNVERIFIED'};
 }catch{return{canonical_tables_present:false,historical_deposits_present:false,historical_reference_columns:[],ready:false,reason:'CANONICAL_DEPOSIT_METADATA_UNAVAILABLE'};}
}
