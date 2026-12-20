// Only the authenticated wallet and portal routes consume a browser session.
// Provider webhooks never depend on the browser cookie.
export function mixedSessions(request) {
 const values=(request.headers.get('cookie')||'').split(';')
  .map(s=>s.trim()).filter(s=>s.startsWith('sw_session='));
 return new Set(values).size>1;
}

// A balance movement is not a final game result. Reconcile only positive
// provider credits here. An absent credit must never be inferred to be a loss.
export async function providerPostings(c,account){
 const {rows:[result]}=await c.query(`WITH recent AS MATERIALIZED (
  SELECT * FROM sw_csa.transactions WHERE account_id=$1 AND currency='ETB'
  AND created_at>=now()-interval '24 hours' AND created_at<now()
  ORDER BY created_at DESC,transaction_id DESC LIMIT 1000
 ), checked AS (
  SELECT r.*, (r.balance_after-r.balance_before=r.amount_minor
   AND t.sender='house' AND t.kind='win' AND t.recipient=r.user_id AND t.amount=r.amount_minor
   AND l.delta=t.amount AND h.delta=-t.amount AND u.role='player'
   AND p.user_id=r.user_id AND g.id IS NOT NULL) IS TRUE AS posted,
   EXISTS(SELECT 1 FROM sw_csa.transactions x WHERE x.account_id=r.account_id
    AND x.player_id=r.player_id AND x.result_status='OK' AND x.rollback
    AND (x.original_transaction_id=r.transaction_id OR
     (x.original_transaction_id IS NULL AND x.round_id=r.round_id
      AND (x.game_id=r.game_id OR x.game_id IS NULL) AND x.movement_type='debit'))) AS reversed
  FROM recent r
  LEFT JOIN sw_rebuild.transfers t ON t.id=r.transfer_id
  LEFT JOIN sw_rebuild.users u ON u.id=r.user_id
  LEFT JOIN sw_rebuild.ledger l ON l.transfer_id=t.id AND l.wallet_id=r.user_id
  LEFT JOIN sw_rebuild.ledger h ON h.transfer_id=t.id AND h.wallet_id='house'
  LEFT JOIN sw_csa.players p ON (p.account_id,p.player_id,p.currency)=(r.account_id,r.player_id,r.currency)
  LEFT JOIN sw_csa.play_sessions g ON (g.id,g.account_id,g.user_id,g.player_id,g.game_id,g.currency)=
    (r.play_session_id,r.account_id,r.user_id,r.player_id,r.game_id,r.currency)
  WHERE r.result_status='OK' AND r.movement_type='credit' AND NOT r.rollback AND r.amount_minor>0
 ), rounds AS (
  -- Include every observed stake in the ordering, even without an award.
  -- A gap breaks a run. The first stake in this window can be mid-session.
  SELECT d.user_id,d.player_id,d.play_session_id,d.game_id,d.round_id,
    min(d.created_at) AS started,
    bool_or(c.posted AND NOT c.reversed) IS TRUE AS credited
  FROM recent d LEFT JOIN checked c
    USING (account_id,user_id,player_id,play_session_id,game_id,round_id)
  WHERE d.movement_type='debit' AND d.result_status='OK' AND NOT d.rollback
   AND d.amount_minor>0 AND d.play_session_id IS NOT NULL
  GROUP BY d.user_id,d.player_id,d.play_session_id,d.game_id,d.round_id
 ), ordered AS (
  SELECT *,count(*) OVER (PARTITION BY user_id,player_id,play_session_id,game_id,started) AS peers
  FROM rounds
 ), observed AS (
  SELECT credited AND peers=1 AS paid,lag(credited AND peers=1) OVER w AS previous_paid,
    row_number() OVER w AS position
  FROM ordered WINDOW w AS (PARTITION BY user_id,player_id,play_session_id,game_id ORDER BY started,round_id)
 )
 SELECT now() as checked_at,
 (SELECT count(*)::int FROM observed) sampled_staked_rounds,
 (SELECT count(*)::int FROM observed WHERE paid AND previous_paid) adjacent_credited_pairs,
 (SELECT count(*)::int FROM observed WHERE paid AND position=1) first_observed_credited,(SELECT count(*)::int FROM recent) movements,
 count(*)::int positive,count(*) FILTER (WHERE posted AND NOT reversed)::int verified,
 count(*) FILTER (WHERE reversed)::int reversed,
 count(*) FILTER (WHERE NOT posted AND NOT reversed)::int needs_review,
 count(DISTINCT user_id) FILTER (WHERE posted AND NOT reversed)::int players,
 count(DISTINCT game_id) FILTER (WHERE posted AND NOT reversed)::int games
 FROM checked`,[account]);
 return result;
}

export async function checkPostings(pool,account){
 let c;
 try{
  c=await pool.connect();
  await c.query("BEGIN READ ONLY; SET LOCAL statement_timeout='2500ms'; SET LOCAL lock_timeout='120ms'; SET LOCAL jit=off");
  const data=await providerPostings(c,account);
  await c.query('COMMIT');
  console.info(JSON.stringify({event:'sw_provider_postings',...data}));
 }catch(e){
  await c?.query('ROLLBACK').catch(()=>{});
  console.warn(JSON.stringify({event:'sw_provider_postings_deferred',code:/^[A-Z0-9]{5}$/.test(e.code)?e.code:'CHECK'}));
 }finally{c?.release()}
}
