import { createHash } from 'node:crypto';
import { accountIdentity, validateMessage, fingerprint, providerPlayerId, transferId, safeBalance, fail } from './contract.mjs';

export const SQL = Object.freeze({
  lockTransaction: "SELECT pg_advisory_xact_lock(hashtextextended($1,0))",
  mapping: `SELECT p.user_id,p.enabled,u.role,u.status FROM sw_csa.players p
 JOIN sw_rebuild.users u ON u.id=p.user_id
 WHERE p.account_id=$1 AND p.player_id=$2 AND p.currency=$3 FOR SHARE OF p,u`,
  wallets: 'SELECT id,balance FROM sw_rebuild.wallets WHERE id=ANY($1::text[]) ORDER BY id FOR UPDATE',
  previous: 'SELECT fingerprint,result_status,user_id FROM sw_csa.transactions WHERE account_id=$1 AND transaction_id=$2',
  transfer: `WITH d AS (
 UPDATE sw_rebuild.wallets SET balance=balance-$3::bigint WHERE id=$1 AND balance >=$3::bigint RETURNING balance),
 cr AS (UPDATE sw_rebuild.wallets SET balance=balance+$3::bigint WHERE id=$2 AND EXISTS(SELECT 1 FROM d) RETURNING balance),
 t AS (INSERT INTO sw_rebuild.transfers(id,sender,recipient,amount,kind,actor)
 SELECT $4,$1,$2,$3::bigint,$5,$6 WHERE EXISTS(SELECT 1 FROM cr) RETURNING id),
 l AS (INSERT INTO sw_rebuild.ledger(transfer_id,wallet_id,delta)
 SELECT t.id,$1,-$3::bigint FROM t UNION ALL SELECT t.id,$2,$3::bigint FROM t RETURNING wallet_id)
 SELECT (SELECT count(*) FROM d)::int debited,(SELECT count(*) FROM cr)::int credited,
 (SELECT count(*) FROM t)::int transferred,(SELECT count(*) FROM l)::int ledger_entries`,
  journal: `INSERT INTO sw_csa.transactions(account_id,transaction_id,player_id,currency,user_id,movement_type,
 amount_minor,fingerprint,rollback,reason,round_id,game_id,result_status,transfer_id,balance_after)
 VALUES($1,$2,$3,$4,$5,$6,$7::bigint,$8,$9,$10,$11,$12,$13,$14,$15::bigint)`,
});
const hash = text => createHash('sha256').update(text).digest('hex');
function contact(profile, existing = {}, submitted = {}) {
  const email = submitted.email ?? profile.email ?? existing.email;
  const phone = submitted.phone ?? profile.phone ?? existing.phone;
  const country = submitted.country ?? profile.country ?? existing.country ?? null;
  if (typeof email !== 'string' || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      typeof phone !== 'string' || !/^\+[1-9]\d{6,14}$/.test(phone)) fail('PLAYER_CONTACT_REQUIRED', 422);
  if (country !== null && (typeof country !== 'string' || !/^[A-Z]{2}$/.test(country))) fail('INVALID_PLAYER_COUNTRY', 422);
  return { email, phone, country };
}
export function createCsaPostgresStore({ pool, accountId, authenticate, houseWalletId = 'house', now = Date.now, acquireTimeoutMs = 1000, transactionTimeoutMs = 6000 } = {}) {
  accountIdentity(accountId);
  if (!pool || typeof pool.connect !== 'function' || typeof houseWalletId !== 'string' || !houseWalletId) fail('CANONICAL_POOL_REQUIRED', 503);
  if (!Number.isSafeInteger(acquireTimeoutMs) || acquireTimeoutMs < 1 || acquireTimeoutMs > 1000 ||
      !Number.isSafeInteger(transactionTimeoutMs) || transactionTimeoutMs < 1 || transactionTimeoutMs > 6000) fail('INVALID_CALLBACK_DEADLINE');
  async function transaction(operation) {
    // Bound pool wait separately. A late connection is returned untouched.
    let acquireTimer, abandoned = false;
    const connection = pool.connect().then(client => { if (abandoned) { client.release(); return null; } return client; });
    let client;
    try {
      client = await Promise.race([connection, new Promise((_, reject) => {
        acquireTimer = setTimeout(() => { abandoned = true; reject(Object.assign(Error('CALLBACK_POOL_BUSY'), {code:'CALLBACK_POOL_BUSY',status:503})); }, acquireTimeoutMs);
      })]);
    } finally { clearTimeout(acquireTimer); }
    let released = false, deadline;
    const work = (async () => {
      await client.query('BEGIN');
      await client.query("SET LOCAL search_path=pg_catalog,sw_rebuild,public");
      await client.query("SET LOCAL lock_timeout='1500ms'");
      await client.query("SET LOCAL statement_timeout='4000ms'");
      const result = await operation(client);
      await client.query('COMMIT');
      return result;
    })();
    try {
      return await Promise.race([work, new Promise((_, reject) => {
        deadline = setTimeout(() => {
          // Destroying this connection cancels unfinished work and makes
          // PostgreSQL roll back its transaction; retry uses the same journal.
          released = true; client.release(true);
          reject(Object.assign(Error('CALLBACK_DEADLINE'), {code:'CALLBACK_DEADLINE',status:503}));
        }, transactionTimeoutMs);
      })]);
    } catch (error) {
      if (!released) await client.query('ROLLBACK').catch(() => {});
      throw error;
    } finally { clearTimeout(deadline); if (!released) client.release(); }
  }
  async function authenticatePlayer(request, client, locked = true) {
    if (authenticate) return authenticate(request, client, locked);
    // Exact established PR25/native-slot cookie/session schema. No alternate
    // authentication token or caller-supplied canonical user ID is accepted.
    const token = request.headers.get('cookie')?.match(/(?:^|;\s*)sw_session=([a-f0-9]{64})(?:;|$)/)?.[1];
    if (!token) fail('PLAYER_LOGIN_REQUIRED', 401);
    const result = await client.query(`SELECT u.id,u.role,u.status FROM sw_rebuild.sessions s JOIN sw_rebuild.users u ON u.id=s.user_id
 WHERE s.token=ANY($1::text[]) AND s.expires>$2${locked ? ' FOR SHARE OF s,u' : ''}`, [[token, hash(token)], now()]);
    if (result.rowCount !== 1 || result.rows[0].role !== 'player' || result.rows[0].status !== 'active') fail('ACTIVE_PLAYER_SESSION_REQUIRED', 401);
    return result.rows[0].id;
  }
  async function profile(request, { register = false, submitted = {} } = {}) {
    if (!submitted || typeof submitted !== 'object' || Array.isArray(submitted) ||
        Object.keys(submitted).some(key => !['email', 'phone', 'country'].includes(key))) fail('INVALID_PROFILE', 400);
    return transaction(async client => {
      const userId = await authenticatePlayer(request, client, true);
      const result = await client.query('SELECT to_jsonb(u) AS profile FROM sw_rebuild.users u WHERE u.id=$1 FOR SHARE', [userId]);
      if (result.rowCount !== 1 || result.rows[0].profile.role !== 'player' || result.rows[0].profile.status !== 'active') fail('ACTIVE_PLAYER_SESSION_REQUIRED', 401);
      const wallet = await client.query('SELECT balance FROM sw_rebuild.wallets WHERE id=$1', [userId]);
      if (wallet.rowCount !== 1) fail('WALLET_NOT_CONFIGURED', 503);
      safeBalance(wallet.rows[0].balance);
      const old = await client.query('SELECT player_id,email,phone,country,enabled FROM sw_csa.players WHERE account_id=$1 AND user_id=$2 AND currency=\'ETB\'', [accountId, userId]);
      if (old.rows[0]?.enabled === false) fail('PLAYER_PROVIDER_BLOCKED', 403);
      const details = contact(result.rows[0].profile, old.rows[0], submitted), playerId = providerPlayerId(accountId, userId);
      if (old.rows[0] && old.rows[0].player_id !== playerId) fail('PLAYER_MAPPING_CONFLICT', 409);
      if (register) await client.query(`INSERT INTO sw_csa.players(account_id,player_id,currency,user_id,email,phone,country)
 VALUES($1,$2,'ETB',$3,$4,$5,$6)
 ON CONFLICT(account_id,user_id,currency) DO UPDATE SET email=excluded.email,phone=excluded.phone,country=excluded.country,updated_at=now()`,
      [accountId, playerId, userId, details.email, details.phone, details.country]);
      return { player_id: playerId, currency: 'ETB', email: details.email, phone: details.phone,
        ...(details.country ? { country: details.country } : {}), mapped: register || old.rowCount === 1 };
    });
  }
  async function apply(input) {
    const message = validateMessage(input), requestFingerprint = fingerprint(message);
    return transaction(async client => {
      if (message.type !== 'balance') await client.query(SQL.lockTransaction, [JSON.stringify(['csa', accountId, message.transaction_id])]);
      const mapped = await client.query(SQL.mapping, [accountId, message.player_id, message.currency]);
      if (mapped.rowCount !== 1 || mapped.rows[0].role !== 'player') fail('PLAYER_UNKNOWN', 404);
      const mapping = mapped.rows[0], userId = mapping.user_id;
      if (userId === houseWalletId) fail('PLAYER_MAPPING_INVALID');
      const locked = await client.query(SQL.wallets, [[userId, houseWalletId]]);
      if (locked.rowCount !== 2) fail('CANONICAL_WALLET_MISSING', 503);
      const player = locked.rows.find(row => row.id === userId), house = locked.rows.find(row => row.id === houseWalletId);
      if (!player || !house) fail('CANONICAL_WALLET_MISSING', 503);
      const balance = safeBalance(player.balance), active = mapping.enabled && mapping.status === 'active';
      if (message.type === 'balance') {
        if (!active) fail('PLAYER_BLOCKED', 403);
        return { status: 'OK', balance };
      }
      const old = await client.query(SQL.previous, [accountId, message.transaction_id]);
      if (old.rowCount) {
        if (old.rowCount !== 1 || old.rows[0].fingerprint !== requestFingerprint || old.rows[0].user_id !== userId) fail('TRANSACTION_ID_CONFLICT', 409);
        // Already accepted credits/debits remain replayable after a block.
        return { status: old.rows[0].result_status, balance };
      }
      if (message.type === 'debit' && !active) fail('PLAYER_BLOCKED', 403);
      const amount = BigInt(message.amount), before = BigInt(player.balance);
      let status = 'OK', after = before, tid = null;
      if (message.type === 'debit' && before < amount) status = 'INSUFFICIENT_FUNDS';
      else if (amount > 0n) {
        after = message.type === 'debit' ? before - amount : before + amount;
        safeBalance(after);
        if (message.type === 'credit' && BigInt(house.balance) < amount) fail('HOUSE_RESERVE_INSUFFICIENT', 503);
        tid = transferId(accountId, message.transaction_id);
        const debit = message.type === 'debit', transferred = await client.query(SQL.transfer,
          [debit ? userId : houseWalletId, debit ? houseWalletId : userId, amount.toString(), tid, debit ? 'bet' : 'win', userId]);
        const counts = transferred.rows[0];
        if (!counts || counts.debited !== 1 || counts.credited !== 1 || counts.transferred !== 1 || counts.ledger_entries !== 2) fail('CANONICAL_TRANSFER_FAILED', 503);
      }
      await client.query(SQL.journal, [accountId, message.transaction_id, message.player_id, message.currency, userId, message.type,
        message.amount.toString(), requestFingerprint, message.rollback, message.reason, message.round_id, message.game_id, status, tid, after.toString()]);
      return { status, balance: safeBalance(after) };
    });
  }
  return Object.freeze({ apply, profile, transaction });
}
