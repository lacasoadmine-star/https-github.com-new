import {readScore} from './live-score.mjs';
import {readDaily} from './daily-tournaments.mjs';
import {createHash} from 'node:crypto';

export const CASHBACK_KINDS = ['cashback', 'daily_cashback', 'cashback_bonus', 'cashback_credit', 'cashback_payout'];
const paymentKinds = [
  'agent_transfer', 'agent_withdrawal', 'agent_cash_withdrawal', 'telebirr_deposit',
  'cbebirr_deposit', 'deposit', 'withdrawal', 'withdrawal_refund', 'withdrawal_reversal',
  'win_time_bonus', ...CASHBACK_KINDS
];

export function createWalletActivity({pool, reportPool=pool, now = Date.now, account=process.env.CSA_KEY_ID}) {
  return async request => {
    const url = new URL(request.url);
    const score=url.searchParams.get('scope')==='live-score';
    const daily=url.searchParams.get('scope')==='tournament';
    if (url.pathname !== '/api/csa/activity' || (!score && !daily && url.searchParams.get('scope') !== 'wallet')) return null;
    const reply = (value, status = 200) => Response.json(value, {
      status, headers: {'cache-control':'private, no-store', 'x-content-type-options':'nosniff'}
    });
    if (request.method !== 'GET') return reply({error:'METHOD_NOT_ALLOWED'}, 405);
    if (score ? [...url.searchParams.keys()].some(k=>!['scope','at','after'].includes(k)||url.searchParams.getAll(k).length!==1) : url.searchParams.size !== (daily && url.searchParams.has('day') ? 2 : 1)) return reply({error:'INVALID_HISTORY_FILTER'}, 400);
    const token = request.headers.get('cookie')?.match(/(?:^|;\s*)sw_session=([a-f0-9]{64})(?:;|$)/)?.[1];
    if (!token) return reply({error:'LOGIN_REQUIRED'}, 401);
    const digest = createHash('sha256').update(token).digest('hex');
    let connection;
    try {
      connection = await (score?reportPool:pool).connect();
      await connection.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
      await connection.query("SET LOCAL statement_timeout='2000ms'");
      const session = await connection.query(`
        SELECT u.id,u.role,u.status FROM sw_rebuild.sessions s
        JOIN sw_rebuild.users u ON u.id=s.user_id
        WHERE s.token=ANY($1::text[]) AND s.expires>$2
      `, [[token, digest], now()]);
      if (session.rowCount !== 1 || session.rows[0].role !== 'player' || session.rows[0].status !== 'active') {
        await connection.query('ROLLBACK');
        return reply({error:'LOGIN_REQUIRED'}, 401);
      }
      const {id} = session.rows[0];
      if(score){
        const result=await readScore(connection,account,id,url.searchParams.get('at'),now(),Number(url.searchParams.get('after')||0));
        await connection.query('COMMIT');
        return reply(result);
      }
      if(daily){
        const result=await readDaily(connection,account,id,now(),url.searchParams.get('day'));
        await connection.query('COMMIT');
        return reply(result);
      }
      const {rows} = await connection.query(`
        SELECT t.id AS transfer_id,t.created_at,t.kind,l.delta::text AS delta
        FROM sw_rebuild.transfers t JOIN sw_rebuild.ledger l ON l.transfer_id=t.id
        WHERE l.wallet_id=$1 AND (t.sender=$1 OR t.recipient=$1)
          AND t.kind=ANY($2::text[])
        ORDER BY t.created_at DESC,t.id DESC LIMIT 50
      `, [id, paymentKinds]);
      await connection.query('COMMIT');
      return reply({currency:'ETB', ledger:rows.map(r => ({...r, id:r.transfer_id}))});
    } catch (error) {
      await connection?.query('ROLLBACK').catch(() => {});
      if(score&&error.code==='INVALID_FILTER')return reply({error:'INVALID_FILTER'},400);
      if(daily && error.code==='INVALID_DAY')return reply({error:'INVALID_DAY'},400);
      return reply({error:'WALLET_ACTIVITY_UNAVAILABLE'}, 503);
    } finally {
      connection?.release();
    }
  };
}


// Readiness only. Existing cashback workers own settlement. These aggregate
// checks avoid a second payout path and contain no account or receipt data.
export async function readCashbackReadiness(pool) {
  let connection;
  try {
    connection = await pool.connect();
    await connection.query('BEGIN READ ONLY');
    await connection.query("SET LOCAL statement_timeout='2000ms'");
    const {rows:[state]} = await connection.query(`
      SELECT coalesce(sum(amount),0)::text total_minor, count(*)::int credits,
        max(created_at) AS latest_credit
      FROM sw_rebuild.transfers WHERE kind=ANY($1::text[])
        AND created_at>=now()-interval '7 days'
    `, [CASHBACK_KINDS]);
    const {rows:relations} = await connection.query(`
      SELECT table_schema,table_name,array_agg(column_name ORDER BY ordinal_position) columns
      FROM information_schema.columns
      WHERE table_schema IN('sw_rebuild','sw_csa','sw_support','sw_agent')
        AND table_name ~ '(cashback|reconcil|round|reward)'
      GROUP BY table_schema,table_name ORDER BY table_schema,table_name LIMIT 40
    `);
    const support = new Set(relations.filter(r => r.table_schema === 'sw_support').map(r => r.table_name));
    let settlement = null;
    if (['cashback_awards', 'cashback_policy', 'cashback_settlements', 'round_jobs', 'verified_rounds'].every(name => support.has(name))) {
      await connection.query('SAVEPOINT diagnostics');
      try {
        const {rows:[summary]} = await connection.query(`
        SELECT
          (SELECT rate_bps FROM sw_support.cashback_policy ORDER BY activated_at DESC LIMIT 1) AS rate_bps,
          (SELECT count(*)::int FROM sw_support.verified_rounds WHERE confirmed AND checked_at >= now()-interval '7 days') AS verified_recent,
          (SELECT count(*)::int FROM sw_support.cashback_awards a JOIN sw_rebuild.transfers t ON t.id=a.transfer_id WHERE a.created_at >= now()-interval '7 days') AS posted_awards,
          (SELECT json_object_agg(status, count) FROM (
            SELECT status::text,count(*)::int FROM sw_support.cashback_awards WHERE created_at >= now()-interval '7 days' GROUP BY status
          ) a) AS awards,
          (SELECT json_object_agg(status, count) FROM (
            SELECT status::text,count(*)::int FROM sw_support.cashback_settlements WHERE created_at >= now()-interval '7 days' GROUP BY status
          ) s) AS settlements,
          (SELECT json_object_agg(status, count) FROM (
            SELECT status::text,count(*)::int FROM sw_support.round_jobs WHERE updated_at >= now()-interval '7 days' GROUP BY status
          ) r) AS jobs
        `);
        settlement = summary;
      } catch (error) {
        await connection.query('ROLLBACK TO SAVEPOINT diagnostics');
        settlement = {unavailable: /^[0-9A-Z]{5}$/.test(error.code || '') ? error.code : 'READ_UNAVAILABLE'};
      }
      await connection.query('RELEASE SAVEPOINT diagnostics');
    }
    await connection.query('COMMIT');
    return {state,relations,settlement};
  } catch {
    await connection?.query('ROLLBACK').catch(() => {});
    return null;
  } finally {
    connection?.release();
  }
}

// Aggregate only. A callback is not proof that a round has ended.
export async function lossCoverage(c,account){
 const q=await c.query(`WITH jobs AS (
  SELECT day,status,unconfirmed_count,updated_at FROM sw_support.round_jobs
  WHERE account_id=$1 AND day < (now() AT TIME ZONE 'Africa/Addis_Ababa')::date
 ), report AS (
  SELECT day::text AS day,count(*)::int jobs,
    count(*) FILTER(WHERE status='DONE' AND unconfirmed_count=0)::int ready,
    count(*) FILTER(WHERE status='RUNNING')::int running,
    count(*) FILTER(WHERE status='RUNNING' AND updated_at<now()-interval '1 hour')::int older,
    count(*) FILTER(WHERE unconfirmed_count>0)::int unresolved
  FROM jobs GROUP BY day
 ), rounds AS (
  SELECT (ended_at AT TIME ZONE 'Africa/Addis_Ababa')::date::text AS day,
   count(*) FILTER(WHERE confirmed AND NOT voided)::int confirmed,
   count(*) FILTER(WHERE NOT confirmed AND NOT voided)::int unchecked
  FROM sw_support.verified_rounds WHERE account_id=$1 GROUP BY 1
 ), posted AS (
  SELECT a.day::text AS day,count(*)::int records,count(t.id)::int paid,coalesce(sum(t.amount),0)::text total
  FROM sw_support.cashback_awards a LEFT JOIN sw_rebuild.transfers t
    ON t.id=a.transfer_id AND t.recipient=a.user_id AND t.amount=a.amount_minor AND t.kind=ANY($2::text[])
  WHERE a.account_id=$1 GROUP BY a.day
 )
 SELECT * FROM report FULL JOIN rounds USING(day) FULL JOIN posted USING(day)
 ORDER BY day DESC LIMIT 366`,[account,CASHBACK_KINDS]);
 const modes=(await c.query(`SELECT
  (SELECT rate_bps FROM sw_support.cashback_policy ORDER BY activated_at DESC LIMIT 1) AS rate,
  (SELECT count(*)::int FROM sw_csa.win_round_plan WHERE account=$1 AND state IN ('scheduled','drawn'))+
  (SELECT count(*)::int FROM sw_csa.win_series_plan WHERE account=$1 AND state IN ('scheduled','drawn'))+
  (SELECT count(*)::int FROM sw_csa.win_time_v1 WHERE account=$1 AND state IN ('scheduled','drawn')) AS promotion_windows`,[account])).rows[0];
 return {...modes,days:q.rows};
}

export async function checkLossCoverage(pool,account){
 let c;
 try{
  c=await pool.connect();
  await c.query("BEGIN READ ONLY;SET LOCAL statement_timeout='4s'; SET LOCAL lock_timeout='150ms';SET LOCAL jit=off");
  const report=await lossCoverage(c,account);
  console.info(JSON.stringify({event:'sw_loss_coverage',rate:report.rate,windows:report.promotion_windows,dates:report.days.length,latest:report.days.slice(0,3).map(({total,...r})=>r)}));
  const tables=['round_jobs','verified_rounds','cashback_settlements','cashback_entries','cashback_awards'];
  const checks=await c.query(`SELECT t.relname AS name,pg_get_constraintdef(k.oid) AS rule FROM pg_constraint k
   JOIN pg_class t ON t.oid=k.conrelid WHERE t.relnamespace='sw_support'::regnamespace
   AND t.relname=ANY($1::text[]) AND k.contype IN ('p','u','c')`,[tables]);
  for(const name of tables)console.info(JSON.stringify({event:'sw_loss_contract',name,rules:checks.rows.filter(r=>r.name===name).map(r=>r.rule)}));
  const posted=await c.query(`SELECT a.status,t.kind, t.sender='house' AS house,
    t.sender=a.user_id AS own,t.actor=a.user_id AS self_actor, t.id=s.transfer_id AS paired,
    s.status AS settlement, e.kind AS entry,e.id=e.transfer_id AS linked,e.delta=t.amount AS matched,count(*)::int AS n
   FROM sw_support.cashback_awards a LEFT JOIN sw_rebuild.transfers t ON a.transfer_id=t.id
   LEFT JOIN sw_support.cashback_settlements s ON s.user_id=a.user_id AND s.settlement_date=a.day
   LEFT JOIN sw_support.cashback_entries e ON e.transfer_id=t.id
   WHERE a.account_id=$1 GROUP BY 1,2,3,4,5,6,7,8,9,10 LIMIT 12`,[account]);
  console.info(JSON.stringify({event:'sw_loss_postings',groups:posted.rows}));
  await c.query('COMMIT');
 }catch(e){
  await c?.query('ROLLBACK').catch(()=>{});
  console.warn(JSON.stringify({event:'sw_loss_review_deferred',code:/^[0-9A-Z]{5}$/.test(e.code||'')?e.code:'RETRY'}));
 }finally{c?.release()}
}
