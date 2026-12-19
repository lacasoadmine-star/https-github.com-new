import {createHash} from 'node:crypto';

export const CASHBACK_KINDS = ['cashback', 'daily_cashback', 'cashback_bonus', 'cashback_credit', 'cashback_payout'];
const paymentKinds = [
  'agent_transfer', 'agent_withdrawal', 'agent_cash_withdrawal', 'telebirr_deposit',
  'cbebirr_deposit', 'deposit', 'withdrawal', 'withdrawal_refund', 'withdrawal_reversal',
  'win_time_bonus', ...CASHBACK_KINDS
];

export function createWalletActivity({pool, now = Date.now}) {
  return async request => {
    const url = new URL(request.url);
    if (url.pathname !== '/api/csa/activity' || url.searchParams.get('scope') !== 'wallet') return null;
    const reply = (value, status = 200) => Response.json(value, {
      status, headers: {'cache-control':'private, no-store', 'x-content-type-options':'nosniff'}
    });
    if (request.method !== 'GET') return reply({error:'METHOD_NOT_ALLOWED'}, 405);
    if (url.searchParams.size !== 1) return reply({error:'INVALID_HISTORY_FILTER'}, 400);
    const token = request.headers.get('cookie')?.match(/(?:^|;\s*)sw_session=([a-f0-9]{64})(?:;|$)/)?.[1];
    if (!token) return reply({error:'LOGIN_REQUIRED'}, 401);
    const digest = createHash('sha256').update(token).digest('hex');
    let connection;
    try {
      connection = await pool.connect();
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
      const {rows} = await connection.query(`
        SELECT t.id AS transfer_id,t.created_at,t.kind,l.delta::text AS delta
        FROM sw_rebuild.transfers t JOIN sw_rebuild.ledger l ON l.transfer_id=t.id
        WHERE l.wallet_id=$1 AND (t.sender=$1 OR t.recipient=$1)
          AND t.kind=ANY($2::text[])
        ORDER BY t.created_at DESC,t.id DESC LIMIT 50
      `, [id, paymentKinds]);
      await connection.query('COMMIT');
      return reply({currency:'ETB', ledger:rows.map(r => ({...r, id:r.transfer_id}))});
    } catch {
      await connection?.query('ROLLBACK').catch(() => {});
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
