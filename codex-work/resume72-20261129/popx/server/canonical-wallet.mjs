import { amount, money, need, isInteger } from './authority.mjs';

/** Calls the recovered canonical interface; never creates an alternate wallet. */
export class CanonicalPopXWallet {
  constructor(sharedWallet) {
    for (const key of ['transaction', 'balance', 'move', 'changed']) need(typeof sharedWallet?.[key] === 'function', 'POPX_CANONICAL_WALLET_REQUIRED');
    this.shared = sharedWallet;
  }
  transaction(user, callback, options) { return this.shared.transaction(user, callback, options); }
  async createReserve(tx, id) {
    await tx.unsafe('INSERT INTO sw_rebuild.wallets(id,balance,credit_limit) VALUES($1,0,0)', [id]);
  }
  async lock(tx, ids) {
    const ordered = [...new Set(ids)].sort();
    const rows = await tx.unsafe('SELECT id FROM sw_rebuild.wallets WHERE id=ANY($1::text[]) ORDER BY id FOR UPDATE', [ordered]);
    need(rows.length === ordered.length, 'POPX_CANONICAL_WALLET_MISSING');
  }
  async read(tx, user) {
    await this.lock(tx, [user]);
    const balance = await this.shared.balance(tx, user);
    const rows = await tx.unsafe('SELECT revision FROM sw_rebuild.live_revisions WHERE user_id=$1', [user]);
    const raw = rows[0]?.revision ?? 0;
    need(/^(0|[1-9]\d*)$/.test(String(raw)), 'POPX_CANONICAL_REVISION_INVALID');
    const revision = Number(raw);
    need(isInteger(revision), 'POPX_CANONICAL_REVISION_OVERFLOW');
    return { balance: money(balance), revision };
  }
  balance(tx, user) { return this.shared.balance(tx, user); }
  async maximumBalance(tx, user) {
    const rows = await tx.unsafe('SELECT max_balance FROM sw_rebuild.account_limits WHERE user_id=$1 FOR SHARE', [user]);
    return rows[0]?.max_balance == null ? null : amount(String(rows[0].max_balance));
  }
  move(tx, from, to, value, id, user, kind, notes) { return this.shared.move(tx, from, to, BigInt(value), id, user, kind, notes); }
  changed(tx, user, event, target, details) { return this.shared.changed(tx, user, event, target, details); }
}
