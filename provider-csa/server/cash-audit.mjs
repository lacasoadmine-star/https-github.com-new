import {readOwnerReport,PLAYER_PAYMENTS} from './owner-reports.mjs';
// One bounded sample on the reporting connection. These are gross postings,
// not net outcomes or final round counts. Payment dates never enter gameplay.
export async function payoutCoverage(pool,account){
 const {rows:[counts]}=await pool.query(`WITH recent AS MATERIALIZED (
   SELECT user_id,game_id,round_id,created_at,amount_minor,transfer_id,balance_after,balance_before
   FROM sw_csa.transactions WHERE account_id=$1 AND currency='ETB' AND result_status='OK'
    AND movement_type='credit' AND NOT rollback AND amount_minor>0 AND game_id IS NOT NULL
    AND round_id IS NOT NULL AND created_at BETWEEN now()-interval '24 hours' AND now()
   ORDER BY created_at DESC LIMIT 5000
  ), payments AS (${PLAYER_PAYMENTS}), dates AS (
   SELECT player_id,min(created_at) FILTER(WHERE direction='deposit') AS first_deposit,
    (array_agg(created_at ORDER BY created_at) FILTER(WHERE direction='deposit'))[2] AS second_deposit,
    min(created_at) FILTER(WHERE direction='withdrawal') AS first_withdrawal,
    max(created_at) FILTER(WHERE direction='withdrawal') AS last_withdrawal
   FROM payments GROUP BY player_id
  ), posted AS (
   SELECT r.user_id,r.game_id,r.round_id,r.created_at>d.first_deposit AND
     (d.second_deposit IS NULL OR r.created_at<d.second_deposit) AS after_one,
     r.created_at>d.first_withdrawal AS after_withdrawal,
     d.second_deposit IS NULL AND d.last_withdrawal>d.first_deposit
      AND r.created_at>d.last_withdrawal AS single_after_cashout
   FROM recent r JOIN sw_rebuild.transfers t ON t.id=r.transfer_id AND t.kind='win'
    AND t.recipient=r.user_id AND t.sender='house' AND t.amount=r.amount_minor
   JOIN sw_rebuild.ledger l ON l.transfer_id=t.id AND l.wallet_id=r.user_id AND l.delta=t.amount
   JOIN sw_rebuild.ledger h ON h.transfer_id=t.id AND h.wallet_id='house' AND h.delta=-t.amount
   LEFT JOIN dates d ON d.player_id=r.user_id
   WHERE r.balance_after-r.balance_before=r.amount_minor
  )
  , repeated_cashout AS (
   SELECT user_id FROM posted WHERE single_after_cashout
   GROUP BY user_id HAVING count(DISTINCT (game_id,round_id))>1
  )
  SELECT (SELECT count(*)::int FROM repeated_cashout) AS repeat_players_after_cashout,
   count(*) FILTER(WHERE single_after_cashout AND user_id IN (SELECT user_id FROM repeated_cashout))::int AS repeat_cashout_postings,
   count(DISTINCT game_id) FILTER(WHERE single_after_cashout AND user_id IN (SELECT user_id FROM repeated_cashout))::int AS repeat_cashout_games,
   count(*)::int AS postings,count(DISTINCT game_id)::int AS games,
   count(*) FILTER(WHERE after_one)::int AS after_one_deposit,
   count(*) FILTER(WHERE after_withdrawal)::int AS after_withdrawal,
   (SELECT count(*)::int FROM (SELECT user_id FROM posted WHERE after_one
     GROUP BY user_id HAVING count(DISTINCT (game_id,round_id))>1) repeated) AS repeat_players_after_one
  FROM posted`,[account]);
 return counts;
}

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
  log({event:'sw_game_payout_coverage',...await payoutCoverage(pool,account)});
 }catch(e){log({event:'sw_cash_audit_deferred',code:/^[0-9A-Z]{5}$/.test(e.code)?e.code:'OTHER'});}
}
