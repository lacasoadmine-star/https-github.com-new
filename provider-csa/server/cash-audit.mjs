import {readOwnerReport,PLAYER_PAYMENTS} from './owner-reports.mjs';
// Aggregate-only diagnostics. The values read are never used to change a
// settlement or wallet. Do not emit addresses, identities, balances or sums.
export async function auditCash(pool,account,log=e=>console.info(JSON.stringify(e))){
 try{
  const {rows}=await pool.query(`WITH cash AS MATERIALIZED (
    SELECT t.id,t.sender,t.recipient,t.actor,t.kind,t.amount,s.role AS sr,d.role AS dr
    FROM sw_rebuild.transfers t
    LEFT JOIN sw_rebuild.users s ON s.id=t.sender LEFT JOIN sw_rebuild.users d ON d.id=t.recipient
    WHERE t.kind IN ('agent_transfer','agent_withdrawal','agent_cash_withdrawal','telebirr_deposit','cbebirr_deposit',
      'deposit','withdrawal','withdrawal_refund','cashback','cashback_bonus')
  )
  SELECT kind,sr,dr,count(*)::int AS n,count(*) FILTER(WHERE sender=actor)::int AS from_actor,
   count(*) FILTER(WHERE recipient=actor)::int AS to_actor FROM cash GROUP BY kind,sr,dr`);
  log({event:'sw_cash_classes',classes:rows});
  const result=await pool.query(`WITH paid AS MATERIALIZED (
   SELECT w.id,w.amount,w.user_id,t.id AS posting,t.amount AS paid,t.kind,t.sender,t.recipient,
    h.amount AS held,h.sender AS held_from,h.recipient AS held_at
   FROM sw_rebuild.withdrawals w
   LEFT JOIN sw_rebuild.transfers t ON t.id='agent-payout:'||w.id::text
   LEFT JOIN sw_rebuild.transfers h ON h.id='hold:'||w.id::text
   WHERE w.status='paid' AND w.method='agent')
   SELECT count(*)::int AS paid,count(*) FILTER(WHERE posting IS NULL OR kind<>'agent_cash_withdrawal'
    OR amount IS DISTINCT FROM paid OR amount IS DISTINCT FROM held OR held_from IS DISTINCT FROM user_id
    OR sender IS DISTINCT FROM held_at OR
    NOT EXISTS(SELECT 1 FROM sw_rebuild.ledger l WHERE l.transfer_id=posting AND l.wallet_id=sender AND l.delta=-paid) OR
    NOT EXISTS(SELECT 1 FROM sw_rebuild.ledger l WHERE l.transfer_id=posting AND l.wallet_id=recipient AND l.delta=paid))::int AS inconsistent
   FROM paid`);
  log({event:'sw_cash_paid_proof',...result.rows[0]});
  const latest=await pool.query(`WITH r AS MATERIALIZED (
   SELECT user_id,movement_type,rollback,transfer_id,amount_minor FROM sw_csa.transactions
   WHERE account_id=$1 AND currency='ETB' AND amount_minor>0 AND result_status='OK' ORDER BY created_at DESC LIMIT 10000
  ) SELECT count(*)::int AS checked,count(*) FILTER(WHERE movement_type='credit' AND NOT rollback)::int AS wins,
   count(DISTINCT user_id) FILTER(WHERE movement_type='credit' AND NOT rollback)::int AS credited_players,
   count(*) FILTER(WHERE rollback)::int AS reversals FROM r`,[account]);
  log({event:'sw_player_paid_credits',...latest.rows[0]});
  // Compare both authenticated report definitions at the same database
  // cutoff. Only booleans are observable outside the reporting context.
  const at=Date.now()-30000;
  const report=await readOwnerReport(pool,new URL('https://wallet.internal/api/owner/transactions'),at);
  const {rows:[checked]}=await pool.query(`WITH p AS (${PLAYER_PAYMENTS})
   SELECT coalesce(sum(amount) FILTER (WHERE direction='deposit'),0)=$2::numeric AS deposits_match,
    coalesce(sum(amount) FILTER (WHERE direction='withdrawal'),0)=$3::numeric AS withdrawals_match
   FROM p WHERE created_at<=$1::timestamptz`,[new Date(at),report.totals.deposit_amount,report.totals.withdrawal_amount]);
  log({event:'sw_cash_report_check',...checked,staff_separated:BigInt(report.totals.staff_funding_amount)>0n});
 }catch(e){log({event:'sw_cash_audit_deferred',code:/^[0-9A-Z]{5}$/.test(e.code)?e.code:'OTHER'});}
}
