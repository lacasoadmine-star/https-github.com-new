// A receipt proves an accepted movement, not the outcome of an entire round.
// Compare gross, non-reversal postings with both legs. Never treat a missing
// credit as a loss. Use the indexed receipt range and no callback connections.
const auditSQL=`
 WITH receipts AS MATERIALIZED (
  SELECT user_id,movement_type,amount_minor,transfer_id,balance_before,balance_after
  FROM sw_csa.transactions
  WHERE account_id=$1 AND currency='ETB' AND movement_type=$2
    AND result_status='OK' AND rollback=false AND amount_minor>0
    AND created_at>=now()-interval '24 hours' AND created_at<=now()
  ORDER BY created_at DESC LIMIT 5000
 ), checked AS (
  SELECT x.*, CASE WHEN movement_type='credit' THEN amount_minor ELSE -amount_minor END AS delta,
     t.amount AS posted, t.sender,t.recipient,t.kind
  FROM receipts x LEFT JOIN sw_rebuild.transfers t ON t.id=x.transfer_id
 )
 SELECT count(*)::int AS checked,
  count(*) FILTER (WHERE posted IS DISTINCT FROM amount_minor
   OR kind IS DISTINCT FROM CASE WHEN delta>0 THEN 'win' ELSE 'bet' END
   OR sender IS DISTINCT FROM CASE WHEN delta>0 THEN 'house' ELSE user_id END
   OR recipient IS DISTINCT FROM CASE WHEN delta>0 THEN user_id ELSE 'house' END
   OR (balance_before IS NOT NULL AND balance_after-balance_before<>delta)
   OR NOT EXISTS (SELECT 1 FROM sw_rebuild.ledger l
     WHERE l.transfer_id=x.transfer_id AND l.wallet_id=x.user_id AND l.delta=x.delta)
   OR NOT EXISTS (SELECT 1 FROM sw_rebuild.ledger l
     WHERE l.transfer_id=x.transfer_id AND l.wallet_id='house' AND l.delta=-x.delta)
  )::int AS inconsistent
 FROM checked x`;
export async function auditProviderReceipts(createPool,account,log=event=>console.info(JSON.stringify(event))){
 let pool,c;
 try{
  pool=createPool();
  c=await pool.connect();
  await c.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
  await c.query("SET LOCAL statement_timeout='2000ms'; SET LOCAL lock_timeout='150ms'; SET LOCAL jit=off");
  const result={event:'csa_receipt_audit',maxPerKind:5000,hours:24};
  for(const kind of ['credit','debit'])result[kind]=(await c.query(auditSQL,[account,kind])).rows[0];
  const guards=await c.query(`SELECT count(*)::int AS n FROM pg_catalog.pg_trigger
    WHERE tgrelid IN ('sw_csa.transactions'::regclass,'sw_csa.ledger_entries'::regclass,'sw_rebuild.ledger'::regclass)
    AND tgname='csa_immutable_financial_record' AND tgenabled IN ('O','A')
    AND tgfoid=to_regprocedure('sw_csa.immutable_financial_record()') AND (tgtype & 58)=58`);
  result.immutableGuards=guards.rows[0].n;
  await c.query('COMMIT');
  log(result);
 }catch(e){
  if(c)await c.query('ROLLBACK').catch(()=>{});
  log({event:'csa_receipt_audit_unavailable',code:/^[A-Z0-9]{5}$/.test(e.code)?e.code:'UNKNOWN'});
 }finally{c?.release();if(pool)await pool.end().catch(()=>{});}
}
