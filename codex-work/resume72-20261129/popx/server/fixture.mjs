/** Synthetic transaction harness only. No network, credentials, provider RNG or real accounts. */
import { createHash } from 'node:crypto';
import { PROTOCOL, GAME_ID, copy } from '../shared-round-contract.mjs';
import { NATIVE_PRESENTATION, NATIVE_ORDINARY_SYMBOLS, NATIVE_MULTIPLIER_SYMBOL, need, serverError } from './authority.mjs';
import { CanonicalPopXWallet } from './canonical-wallet.mjs';
import { PopXService } from './service.mjs';

export const fixtureId = value => `00000000-0000-4000-8000-${String(value).padStart(12, '0')}`;
export const FIXTURE_MODEL = Object.freeze({ model_version: 'isolated-popx-native9-script-v1', model_sha256: 'a'.repeat(64) });
export const fixtureActor = (userId = 'player-a', sessionId = 'b'.repeat(64)) => ({ userId, sessionId, account_scope: createHash('sha256').update('isolated.invalid:' + userId).digest('hex') });
const key = (user, request) => user + ':' + request;
const sortTickets = rows => rows.sort((a, b) => a.round_sequence - b.round_sequence || a.slot - b.slot);

export class MemoryCanonicalDatabase {
  constructor() {
    this.data = { wallets: new Map([['house', 1000000n], ['player-a', 10000n], ['player-b', 10000n], ['external-source', 10000n]]), revisions: new Map(), limits: new Map(),
      users: new Map([['player-a', true], ['player-b', true]]), tickets: new Map(), requests: new Map(), views: new Map(), transfers: new Map(), ledger: [], audit: [], trace: [] };
    this.tail = Promise.resolve(); this.failAfterMove = null; this.moveAttempts = 0;
    this.shared = {
      transaction: (user, callback, options) => this.transaction(user, callback, options),
      balance: async (tx, id) => { need(tx.data.wallets.has(id), 'WALLET_NOT_FOUND'); return tx.data.wallets.get(id); },
      move: async (tx, from, to, amount, id, actor, kind, notes) => {
        amount = BigInt(amount); if (amount === 0n) return;
        need(amount > 0n && from !== to, 'INVALID_TRANSFER');
        const old = tx.data.transfers.get(id);
        if (old) { need(old.from === from && old.to === to && old.amount === amount, 'TRANSFER_CONFLICT'); return; }
        need(tx.data.wallets.has(from) && tx.data.wallets.has(to), 'WALLET_NOT_FOUND');
        need(tx.data.wallets.get(from) >= amount, from === 'house' ? 'BANKROLL_CAPACITY_UNAVAILABLE' : 'INSUFFICIENT_FUNDS');
        tx.data.transfers.set(id, { from, to, amount, actor, kind, notes });
        tx.data.wallets.set(from, tx.data.wallets.get(from) - amount); tx.data.wallets.set(to, tx.data.wallets.get(to) + amount);
        tx.data.ledger.push({ transfer_id: id, wallet_id: from, delta: -amount }, { transfer_id: id, wallet_id: to, delta: amount });
        tx.data.trace.push({ op: 'move', id, kind });
        this.moveAttempts++;
        if (this.failAfterMove === this.moveAttempts) throw serverError('INJECTED_IO_FAILURE', 503);
      },
      changed: async (tx, user, event, target, details) => {
        tx.data.audit.push({ user, event, target, details: copy(details) });
        tx.data.revisions.set(user, (tx.data.revisions.get(user) ?? 0) + 1);
      },
    };
  }
  async transaction(user, callback, { requireActive = true } = {}) {
    const previous = this.tail; let release; this.tail = new Promise(resolve => { release = resolve; });
    await previous;
    const data = structuredClone(this.data);
    try {
      if (!data.users.has(user)) throw serverError('PLAYER_REQUIRED', 403);
      if (requireActive && !data.users.get(user)) throw serverError('ACCOUNT_BLOCKED', 403);
      data.trace.push({ op: 'account', user, requireActive });
      const tx = { data, unsafe: async (sql, args = []) => {
        if (sql.startsWith('INSERT INTO sw_rebuild.wallets')) { need(!data.wallets.has(args[0]), 'WALLET_EXISTS'); data.wallets.set(args[0], 0n); return []; }
        if (sql.startsWith('SELECT id FROM sw_rebuild.wallets')) { data.trace.push({ op: 'wallets', ids: [...args[0]] }); return args[0].filter(id => data.wallets.has(id)).map(id => ({ id })); }
        if (sql.startsWith('SELECT revision FROM sw_rebuild.live_revisions')) return data.revisions.has(args[0]) ? [{ revision: data.revisions.get(args[0]) }] : [];
        if (sql.startsWith('SELECT max_balance FROM sw_rebuild.account_limits')) return data.limits.has(args[0]) ? [{ max_balance: String(data.limits.get(args[0])) }] : [];
        throw Error('UNEXPECTED_FIXTURE_SQL');
      } };
      const value = await callback(tx, { id: user, role: 'player', status: data.users.get(user) ? 'active' : 'blocked' });
      this.data = data; return value;
    } finally { release(); }
  }
  total() { return [...this.data.wallets.values()].reduce((sum, value) => sum + value, 0n); }
}

export class MemoryPopXStore {
  async request(tx, user, id) { return structuredClone(tx.data.requests.get(key(user, id)) ?? null); }
  async saveRequest(tx, user, command, digest, response) { const k = key(user, command.request_id); need(!tx.data.requests.has(k), 'REQUEST_EXISTS'); tx.data.requests.set(k, { request_digest: digest, command: copy(command), response: copy(response) }); }
  async active(tx, user, { lock = false } = {}) { if (lock) tx.data.trace.push({ op: 'tickets', user }); return sortTickets([...tx.data.tickets.values()].filter(row => row.user_id === user && ['queued', 'active'].includes(row.status)).map(copy)); }
  async current(tx, user) {
    const rows = [...tx.data.tickets.values()].filter(row => row.user_id === user), result = [];
    for (const slot of [1, 2]) { const row = rows.filter(row => row.slot === slot).sort((a, b) => b.round_sequence - a.round_sequence || b.created_at - a.created_at)[0]; if (row) result.push(copy(row)); }
    return result;
  }
  async byId(tx, user, id) { const row = tx.data.tickets.get(id); return row?.user_id === user ? copy(row) : null; }
  async roundSlot(tx, user, round, slot) { return copy([...tx.data.tickets.values()].find(row => row.user_id === user && row.round_id === round && row.slot === slot) ?? null); }
  async insertTicket(tx, row) {
    need(!tx.data.tickets.has(row.id) && !await this.roundSlot(tx, row.user_id, row.round_id, row.slot), 'TICKET_UNIQUE');
    need(!(await this.active(tx, row.user_id)).some(old => old.slot === row.slot), 'TICKET_SLOT_UNIQUE');
    tx.data.tickets.set(row.id, copy(row));
  }
  async updateTicket(tx, previous, row) { need(tx.data.tickets.get(row.id)?.version === previous.version, 'POPX_TICKET_WRITE_CONFLICT'); tx.data.tickets.set(row.id, copy(row)); }
  async ownerView(tx, user) { return structuredClone(tx.data.views.get(user) ?? null); }
  async saveView(tx, user, scope, revision, fingerprint, snapshot) { tx.data.views.set(user, { account_scope: scope, revision, fingerprint, snapshot: copy(snapshot) }); }
  async activeUsers(db, limit) { return [...new Set([...db.data.tickets.values()].filter(row => ['queued', 'active'].includes(row.status)).map(row => row.user_id))].sort().slice(0, limit); }
}

export class ScriptedNativeAuthority {
  constructor() {
    this.descriptor = { game_id: GAME_ID, ...FIXTURE_MODEL, presentation: NATIVE_PRESENTATION, implementation: 'isolated-scripted-native-authority', shared_rounds: true, ticket_slots: 2,
      server_auto_cashout: true, recoverable_auto_cashout: true, idempotent_recovery: true, rows: 5, columns: 6, symbols: { ordinary: [...NATIVE_ORDINARY_SYMBOLS], multiplier_coin: NATIVE_MULTIPLIER_SYMBOL } };
    this.view = { round: { round_id: fixtureId(1), sequence: 1, version: 0, phase: 'betting', board: Array.from({ length: 5 }, () => NATIVE_ORDINARY_SYMBOLS.slice(0, 6)), multiplier_bps: 10000, next_event_at: 1000 },
      bet_window: { round_id: fixtureId(1), sequence: 1, version: 0, closes_at: 1000, kind: 'current' },
      limits: { min_stake: '1.00', max_stake: '40000.00', step_stake: '1.00', min_auto_cashout_bps: 10100, max_auto_cashout_bps: 10000000 } };
    this.ready = true; this.liability = '1000'; this.quote = '200'; this.results = new Map(); this.locks = []; this.pause = null;
  }
  advance(phase, { version = this.view.round.version + 1, multiplier = phase === 'settled' ? 0 : 20000 } = {}) {
    this.view.round = { ...this.view.round, version, phase, multiplier_bps: multiplier, next_event_at: phase === 'settled' ? null : 2000 };
    this.view.bet_window = phase === 'betting' ? { ...this.view.bet_window, version } : null;
  }
  nextRound() {
    const sequence = this.view.round.sequence + 1;
    this.view.round = { ...this.view.round, round_id: fixtureId(sequence), sequence, version: 0, phase: 'betting', multiplier_bps: 10000, next_event_at: 3000 };
    this.view.bet_window = { round_id: fixtureId(sequence), sequence, version: 0, closes_at: 3000, kind: 'current' };
  }
  async lock(tx, { roundIds, userId }) {
    tx.data.trace.push({ op: 'authority', user: userId, ids: [...roundIds] }); this.locks.push([...roundIds]);
    if (this.pause) await this.pause;
    const view = copy(this.view), results = new Map(this.results), quote = this.quote, liability = this.liability;
    const result = (ticket, extra) => ({ round_id: ticket.round_id, round_sequence: ticket.round_sequence, ...FIXTURE_MODEL, authority_version: view.round.version,
      event_id: `fixture:${view.round.round_id}:${view.round.version}`, ...extra });
    return { ready: this.ready, view,
      place: async command => ({ round_id: command.round_id, round_sequence: command.round_sequence, authority_version: command.expected_round_version, status: 'queued', liability_minor: liability, expires_at: 10000, cancel_allowed: true }),
      assess: async ticket => {
        if (results.has(ticket.id)) return result(ticket, results.get(ticket.id));
        if (view.round.phase === 'settled') return result(ticket, { status: 'lost', payout_minor: '0', cashout_minor: null, cancel_allowed: false, cashout_allowed: false, reason: 'round_lost' });
        const queued = view.round.phase === 'betting';
        return result(ticket, { status: queued ? 'queued' : 'active', payout_minor: null, cashout_minor: queued ? null : quote, cancel_allowed: queued, cashout_allowed: !queued, reason: 'round_state' });
      },
      collect: async ticket => result(ticket, { status: 'cashed_out', payout_minor: quote, cashout_minor: null, cancel_allowed: false, cashout_allowed: false, reason: 'manual_cashout' }),
    };
  }
}

export function fixture(options = {}) {
  const db = new MemoryCanonicalDatabase(), store = new MemoryPopXStore(), authority = Object.hasOwn(options, 'authority') ? options.authority : new ScriptedNativeAuthority();
  const wallet = new CanonicalPopXWallet(db.shared); let serial = 100, time = 100, commandSerial = 1000;
  const admission = { cross_game_guards_installed: true, wallet_revision_covers_all_changes: true, canPlace: async () => true, assertNoForeignActive: async () => true };
  const service = new PopXService({ model: FIXTURE_MODEL, wallet, store, authority, admission, sql: db, now: () => time, id: () => fixtureId(serial++) });
  const actor = fixtureActor();
  const command = (slot = 1, change = {}, owner = actor) => ({ protocol: PROTOCOL, game_id: GAME_ID, ...FIXTURE_MODEL, account_scope: owner.account_scope, request_id: fixtureId(commandSerial++), slot, action: 'place',
    round_id: authority?.view.round.round_id ?? fixtureId(1), round_sequence: authority?.view.round.sequence ?? 1, expected_round_version: authority?.view.round.version ?? 0, stake: '1.00', auto_cashout_bps: null, ...change });
  const ticketCommand = (ticket, action, owner = actor) => ({ protocol: PROTOCOL, game_id: GAME_ID, ...FIXTURE_MODEL, account_scope: owner.account_scope, request_id: fixtureId(commandSerial++), slot: ticket.slot, action,
    round_id: ticket.round_id, round_sequence: ticket.round_sequence, ticket_id: ticket.ticket_id, expected_ticket_version: ticket.version });
  return { db, wallet, store, authority, admission, service, actor, command, ticketCommand, setTime: value => { time = value; } };
}
