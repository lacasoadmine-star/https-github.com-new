// Test-only exact retained host callback source. No boot, credentials or private inputs.
export function bindCurrentHostCallbacks({pool,fail,hash,houseFor}) {
  async function authenticate(req, c = pool, locked2 = false) {
    const raw = req.headers.get("cookie")?.match(/(?:^|;\s*)sw_session=([a-f0-9]{64})(?:;|$)/)?.[1];
    if (!raw) fail(401, "PLAYER_LOGIN_REQUIRED");
    const r = await c.query(`SELECT u.id,u.role,u.status FROM sw_rebuild.sessions s JOIN sw_rebuild.users u ON u.id=s.user_id WHERE s.token=ANY($1::text[]) AND s.expires>$2${locked2 ? " FOR SHARE OF s,u" : ""}`, [[raw, hash(raw)], Date.now()]);
    if (r.rowCount !== 1 || r.rows[0].role !== "player" || r.rows[0].status !== "active") fail(401, "ACTIVE_PLAYER_SESSION_REQUIRED");
    return r.rows[0].id;
  }
  async function rawBalance(c, uid) {
    const r = await c.query("SELECT balance FROM sw_rebuild.wallets WHERE id=$1", [uid]);
    if (r.rowCount !== 1) fail(503, "WALLET_NOT_CONFIGURED");
    return r.rows[0].balance;
  }
  async function rawLockWallets(c, uid) {
    const r = await c.query("SELECT id,balance FROM sw_rebuild.wallets WHERE id=ANY($1::text[]) ORDER BY id FOR UPDATE", [[uid, houseFor(uid)]]);
    if (r.rowCount !== 2) fail(503, "PLAYER_OR_HOUSE_WALLET_MISSING");
    return r.rows;
  }
  async function move(c, uid, round, game, kind, amount, from, to) {
    if (amount <= 0n) throw Error("POSITIVE_TRANSFER_REQUIRED");
    const tid = "nine:" + round + ":" + kind;
    const r = await c.query(
      `WITH d AS (
 UPDATE sw_rebuild.wallets SET balance=balance-$3::bigint WHERE id=$1 AND balance >=$3::bigint RETURNING balance),
 cr AS (UPDATE sw_rebuild.wallets SET balance=balance+$3::bigint WHERE id=$2 AND EXISTS(SELECT 1 FROM d) RETURNING balance),
 t AS (INSERT INTO sw_rebuild.transfers(id,sender,recipient,amount,kind,actor) SELECT $4,$1,$2,$3::bigint,$5,$6 WHERE EXISTS(SELECT 1 FROM cr) RETURNING id),
 l AS (INSERT INTO sw_rebuild.ledger(transfer_id,wallet_id,delta) SELECT t.id,$1,-$3::bigint FROM t UNION ALL SELECT t.id,$2,$3::bigint FROM t),
 audit AS (INSERT INTO sw_nine.wallet_transactions(user_id,round_id,game_id,type,amount,balance_after,transfer_id)
 SELECT $6,$7::uuid,$8,$9,$3::bigint,CASE WHEN $6=$1 THEN (SELECT balance FROM d) ELSE (SELECT balance FROM cr) END,t.id FROM t RETURNING id)
 SELECT (SELECT count(*) FROM d)::int debited,(SELECT count(*) FROM cr)::int credited,(SELECT count(*) FROM audit)::int recorded`,
      [from, to, amount.toString(), tid, kind === "BET" ? "bet" : kind === "GAMBLE_BET" ? "gamble_bet" : kind === "GAMBLE_WIN" ? "gamble_win" : "win", uid, round, game, kind]
    );
    if (r.rows[0].debited !== 1) fail(from === uid ? 402 : 503, from === uid ? "INSUFFICIENT_FUNDS" : "HOUSE_RESERVE_INSUFFICIENT");
    if (r.rows[0].credited !== 1 || r.rows[0].recorded !== 1) fail(503, "CREDIT_ACCOUNT_MISSING");
  }
  return {authenticate,rawBalance,rawLockWallets,move};
}
