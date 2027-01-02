import { createHash } from 'node:crypto';
import { accountIdentity, validateMessage, fingerprint, providerPlayerId, transferId, safeBalance, fail, enforceNewEtbStake } from './contract.mjs';
import {playerContacts} from './contacts.mjs';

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
 amount_minor,fingerprint,rollback,reason,round_id,game_id,result_status,transfer_id,balance_after,balance_before,entry_type,original_transaction_id)
 VALUES($1,$2,$3,$4,$5,$6,$7::bigint,$8,$9,$10,$11,$12,$13,$14,$15::bigint,$16::bigint,$17,$18)`,
});
const hash = text => createHash('sha256').update(text).digest('hex');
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
      await client.query(`BEGIN;
        SET LOCAL search_path=pg_catalog,sw_rebuild,public;
        SET LOCAL lock_timeout='1500ms';
        SET LOCAL statement_timeout='4000ms'`);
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
      const details = playerContacts(result.rows[0].profile, old.rows[0], submitted), playerId = providerPlayerId(accountId, userId);
      if (old.rows[0] && old.rows[0].player_id !== playerId) fail('PLAYER_MAPPING_CONFLICT', 409);
      if (register) await client.query(`INSERT INTO sw_csa.players(account_id,player_id,currency,user_id,email,phone,country)
 VALUES($1,$2,'ETB',$3,$4,$5,$6)
 ON CONFLICT(account_id,user_id,currency) DO UPDATE SET email=excluded.email,phone=excluded.phone,country=excluded.country,updated_at=now()`,
      [accountId, playerId, userId, details.email, details.phone, details.country]);
      return { player_id: playerId, currency: 'ETB', email: details.email, phone: details.phone,
        ...(details.country ? { country: details.country } : {}), mapped: register || old.rowCount === 1 };
    });
  }
  async function apply(input, options = {}) {
    const cancelling=input?.type==='rollback',originalId=options.originalTransactionId||null;
    let message=validateMessage(cancelling?{...input,type:'debit',rollback:true}:input);
    if(options.strict&&(!Number.isSafeInteger(message.amount)||message.amount<=0||!message.round_id))fail('INVALID_OFFICIAL_MOVEMENT');
    if(cancelling&&(typeof originalId!=='string'||!originalId||originalId.length>256||originalId===message.transaction_id))fail('ORIGINAL_TRANSACTION_REQUIRED');
    const requestFingerprint=cancelling?hash(JSON.stringify({...message,type:'rollback',original_transaction_id:originalId})):fingerprint(message);
    return transaction(async client => {
      if (message.type !== 'balance') for(const key of [...new Set([message.transaction_id,...(originalId?[originalId]:[])])].sort())await client.query(SQL.lockTransaction, [JSON.stringify(['csa', accountId, key])]);
      const mapped = await client.query(SQL.mapping, [accountId, message.player_id, message.currency]);
      if (mapped.rowCount !== 1 || mapped.rows[0].role !== 'player') fail('PLAYER_UNKNOWN', 404);
      const mapping = mapped.rows[0], userId = mapping.user_id;
      if (userId === houseWalletId) fail('PLAYER_MAPPING_INVALID');
      // The transaction-id advisory lock is already held. Replays only
      // require the immutable journal and a committed current balance.
      if (message.type !== 'balance') {
        const old = await client.query(SQL.previous, [accountId, message.transaction_id]);
        if (old.rowCount) {
          if (old.rowCount !== 1 || old.rows[0].fingerprint !== requestFingerprint || old.rows[0].user_id !== userId) fail('TRANSACTION_ID_CONFLICT', 409);
          const wallet = await client.query('SELECT balance FROM sw_rebuild.wallets WHERE id=$1', [userId]);
          if (wallet.rowCount !== 1) fail('CANONICAL_WALLET_MISSING', 503);
          return { status:old.rows[0].result_status, balance:safeBalance(wallet.rows[0].balance) };
        }
      }
      enforceNewEtbStake(message);
      const locked = await client.query(SQL.wallets, [[userId, houseWalletId]]);
      if (locked.rowCount !== 2) fail('CANONICAL_WALLET_MISSING', 503);
      const player = locked.rows.find(row => row.id === userId), house = locked.rows.find(row => row.id === houseWalletId);
      if (!player || !house) fail('CANONICAL_WALLET_MISSING', 503);
      safeBalance(house.balance);
      const balance = safeBalance(player.balance), active = mapping.enabled && mapping.status === 'active';
      if (message.type === 'balance') {
        if (!active) fail('PLAYER_BLOCKED', 403);
        return { status: 'OK', balance };
      }
      if (!active) fail('PLAYER_BLOCKED', 403);
      if(cancelling){
        const source=await client.query('SELECT user_id,player_id,currency,round_id,amount_minor,movement_type,rollback,result_status,game_id FROM sw_csa.transactions WHERE account_id=$1 AND transaction_id=$2',[accountId,originalId]);
        const original=source.rows[0];if(!original)fail('ORIGINAL_TRANSACTION_NOT_FOUND',409);
        if(options.originalDebitOnly&&original.movement_type!=='debit')fail('ROLLBACK_DEBIT_REQUIRED',409);
        if(original.result_status!=='OK'||original.rollback||original.user_id!==userId||original.player_id!==message.player_id||original.currency!==message.currency||original.round_id!==message.round_id||(original.game_id!=null&&message.game_id!=null&&original.game_id!==message.game_id)||BigInt(original.amount_minor)!==BigInt(message.amount))fail('ROLLBACK_REFERENCE_CONFLICT',409);
        const reversed=await client.query("SELECT transaction_id FROM sw_csa.transactions WHERE account_id=$1 AND original_transaction_id=$2 AND result_status='OK'",[accountId,originalId]);if(reversed.rowCount)fail('TRANSACTION_ALREADY_ROLLED_BACK',409);
        message={...message,type:original.movement_type==='debit'?'credit':'debit'};
      }
      const amount = BigInt(message.amount), before = BigInt(player.balance);
      let status = 'OK', after = before, tid = null;
      if (message.type === 'debit' && before < amount) status = 'INSUFFICIENT_FUNDS';
      else if (amount > 0n) {
        after = message.type === 'debit' ? before - amount : before + amount;
        safeBalance(after);
        if (message.type === 'credit' && BigInt(house.balance) < amount) fail('HOUSE_RESERVE_INSUFFICIENT', 503);
        safeBalance(message.type==='debit'?BigInt(house.balance)+amount:BigInt(house.balance)-amount);
        tid = transferId(accountId, message.transaction_id);
        const debit = message.type === 'debit', transferred = await client.query(SQL.transfer,
          [debit ? userId : houseWalletId, debit ? houseWalletId : userId, amount.toString(), tid, debit ? 'bet' : 'win', userId]);
        const counts = transferred.rows[0];
        if (!counts || counts.debited !== 1 || counts.credited !== 1 || counts.transferred !== 1 || counts.ledger_entries !== 2) fail('CANONICAL_TRANSFER_FAILED', 503);
      }
      await client.query(SQL.journal, [accountId, message.transaction_id, message.player_id, message.currency, userId, message.type,
        message.amount.toString(), requestFingerprint, message.rollback, message.reason, message.round_id, message.game_id, status, tid, after.toString(),before.toString(),options.strict?(message.rollback?'ROLLBACK':message.type.toUpperCase()):null,originalId]);
      return { status, balance: safeBalance(after) };
    });
  }
  async function clientBalance(request){return transaction(async client=>{const userId=await authenticatePlayer(request,client,true);const result=await client.query('SELECT balance FROM sw_rebuild.wallets WHERE id=$1 FOR SHARE',[userId]);if(result.rowCount!==1)fail('WALLET_NOT_CONFIGURED',503);return{status:'OK',balance:safeBalance(result.rows[0].balance)};});}
  return Object.freeze({ apply, profile, clientBalance, transaction });
}
