// Inspect existing native Agent reservations. No identity, amount or balance
// is logged, and this routine cannot create/settle/cancel a withdrawal.
export async function auditWithdrawalLedger(createPool,log=record=>console.info(JSON.stringify(record))){
 let pool,client;
 try{
  pool=createPool();client=await pool.connect();await client.query('BEGIN READ ONLY');await client.query("SET LOCAL statement_timeout='1500ms'");
  const result=await client.query(`SELECT count(*)::int pending,
   count(*) FILTER(WHERE t.id IS NULL OR t.sender<>w.user_id OR t.amount<>w.amount OR
    t.sender=t.recipient OR (SELECT count(*) FROM sw_rebuild.ledger l WHERE l.transfer_id=t.id)<>2 OR
    coalesce((SELECT sum(delta) FROM sw_rebuild.ledger l WHERE l.transfer_id=t.id),1)<>0 OR
    (SELECT delta FROM sw_rebuild.ledger l WHERE l.transfer_id=t.id AND l.wallet_id=t.sender) IS DISTINCT FROM -w.amount OR
    (SELECT delta FROM sw_rebuild.ledger l WHERE l.transfer_id=t.id AND l.wallet_id=t.recipient) IS DISTINCT FROM w.amount)::int inconsistent
   FROM sw_rebuild.withdrawals w LEFT JOIN sw_rebuild.transfers t ON t.id='hold:'||w.id::text
   WHERE w.status='pending' AND w.method='agent'`);
  const row=result.rows[0];if(!Number.isSafeInteger(row?.pending)||!Number.isSafeInteger(row?.inconsistent))throw Error('AUDIT_SHAPE');
  log({event:'superwin_native_withdrawal_ledger_audit',pending:row.pending,inconsistent:row.inconsistent,readOnly:true,financialWrites:0});
 }catch{log({event:'superwin_native_withdrawal_ledger_audit',unavailable:true,readOnly:true,financialWrites:0});}
 finally{if(client){await client.query('ROLLBACK').catch(()=>{});client.release();}if(pool)await pool.end().catch(()=>{});}
}
