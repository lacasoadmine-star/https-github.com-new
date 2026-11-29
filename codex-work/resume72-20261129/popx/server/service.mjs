import { createHash, randomUUID } from 'node:crypto';
import { PROTOCOL, GAME_ID, UUID, modelIdentity, validateCommand, validateDraft, validateSnapshot, validateAck, canonical, copy, minor, same, mergeSnapshot } from '../shared-round-contract.mjs';
import { TERMINAL, amount, money, need, isInteger, serverError, validateActor, lockAuthority, validateAssessment } from './authority.mjs';

const hash = value => createHash('sha256').update(canonical(value)).digest('hex');
class Rejection extends Error { constructor(code) { super(code); this.code = code; } }
const reject = (test, code) => { if (!test) throw new Rejection(code); };
const live = row => !TERMINAL.has(row.status);
const publicTicket = row => copy(row.public);

/** Unmounted composition. No authority, admission policy, migrations or RNG defaults. */
export class PopXService {
  constructor({ model, wallet, store, authority = null, admission = null, sql = null, now = Date.now, id = randomUUID } = {}) {
    this.model = modelIdentity(model); this.wallet = wallet; this.store = store;
    this.authority = authority; this.admission = admission; this.sql = sql; this.now = now; this.id = id;
    for (const key of ['transaction', 'lock', 'read', 'balance', 'maximumBalance', 'createReserve', 'move', 'changed']) need(typeof wallet?.[key] === 'function', 'POPX_CANONICAL_WALLET_REQUIRED');
    for (const key of ['request', 'saveRequest', 'active', 'current', 'byId', 'roundSlot', 'insertTicket', 'updateTicket', 'ownerView', 'saveView', 'activeUsers']) need(typeof store?.[key] === 'function', 'POPX_STORE_REQUIRED');
  }
  clock() { const value = this.now(); need(isInteger(value), 'POPX_SERVER_CLOCK'); return value; }
  uuid() { const value = this.id(); need(UUID.test(value ?? ''), 'POPX_SERVER_ID'); return value; }
  async allowed(tx, user, lease) {
    const a = this.admission;
    if (!lease.ready || a?.cross_game_guards_installed !== true || a?.wallet_revision_covers_all_changes !== true || typeof a.canPlace !== 'function' || typeof a.assertNoForeignActive !== 'function') return false;
    return await a.canPlace(tx, user, this.model) === true;
  }
  async prepare(tx, user, now, roundIds = []) {
    const current = await this.store.active(tx, user);
    need(current.length <= 2 && current.every(row => row.model_version === this.model.model_version && row.model_sha256 === this.model.model_sha256), 'POPX_RETAINED_AUTHORITY_REQUIRED');
    const { lease } = await lockAuthority(this.authority, this.model, tx, { now, userId: user, roundIds: [...roundIds, ...current.map(row => row.round_id)] });
    const active = await this.store.active(tx, user, { lock: true });
    need(same(active.map(row => row.id), current.map(row => row.id)), 'POPX_ACCOUNT_SERIALIZATION_REQUIRED');
    // Canonical player lock -> authority round locks -> owned ticket rows -> all
    // existing wallet rows in sorted order. New reserve IDs are private to this
    // transaction; no second player's account is ever settled under these locks.
    await this.wallet.lock(tx, [user, 'house', ...active.map(row => row.reserve_wallet)]);
    return { lease, active };
  }
  assessmentPublic(row, result) {
    return { ticket_id: row.id, accepted_request_id: row.accepted_request_id, slot: row.slot, round_id: row.round_id, round_sequence: row.round_sequence,
      version: row.version, status: result.status, stake: money(row.stake_minor), auto_cashout_bps: row.auto_cashout_bps,
      cashout_amount: result.cashout_minor === null ? null : money(result.cashout_minor), payout: result.payout_minor === null ? null : money(result.payout_minor),
      allowed_actions: [...(result.cancel_allowed ? ['cancel'] : []), ...(result.cashout_allowed ? ['cashout'] : [])] };
  }
  async settle(tx, row, result, now, { requestId = null, entryId = null } = {}) {
    need(live(row) && ['cancelled', 'cashed_out', 'lost'].includes(result.status), 'POPX_ALREADY_SETTLED');
    const credit = amount(result.payout_minor), reserve = await this.wallet.balance(tx, row.reserve_wallet);
    need(reserve === amount(row.liability_minor) && credit <= reserve, 'POPX_RESERVE_INTEGRITY');
    const before = await this.wallet.read(tx, row.user_id);
    const transfer = credit > 0n ? entryId ?? this.uuid() : null;
    if (credit > 0n) await this.wallet.move(tx, row.reserve_wallet, row.user_id, credit, transfer, row.user_id, result.status === 'cancelled' ? 'casino_refund' : 'casino_win', GAME_ID);
    await this.wallet.move(tx, row.reserve_wallet, 'house', reserve - credit, `px:${row.id}:release`, row.user_id, 'casino_reserve_release', GAME_ID);
    const next = { ...row, status: result.status, version: row.version + 1, authority_version: result.authority_version, settled_at: now, settlement_event: result.event_id, settlement_transfer: transfer };
    next.public = this.assessmentPublic(next, { ...result, cashout_minor: null, cancel_allowed: false, cashout_allowed: false });
    await this.store.updateTicket(tx, row, next);
    await this.wallet.changed(tx, row.user_id, `casino.popx.${result.status}`, row.id, { game: GAME_ID, model_version: row.model_version, model_sha256: row.model_sha256,
      round_id: row.round_id, round_sequence: row.round_sequence, slot: row.slot, version: next.version, payout_minor: String(credit), reason: result.reason,
      authority_event_id: result.event_id, request_id: requestId, transfer_id: transfer });
    const after = await this.wallet.read(tx, row.user_id);
    need(minor(before.balance) + credit === minor(after.balance) && after.revision > before.revision, 'POPX_CANONICAL_SETTLEMENT_RECEIPT');
    return { row: next, receipt: requestId === null ? null : { entry_id: transfer, request_id: requestId, ticket_id: row.id, round_id: row.round_id, revision: after.revision,
      currency: 'ETB', balance_before: before.balance, balance_after: after.balance, debit: '0.00', credit: money(credit) } };
  }
  async synchronize(tx, user, lease, rows, now) {
    let settled = 0;
    for (const row of rows) {
      if (!live(row)) continue;
      const result = validateAssessment(await lease.assess(copy(row)), row, this.model);
      if (TERMINAL.has(result.status)) { await this.settle(tx, row, result, now); settled++; continue; }
      const draft = this.assessmentPublic(row, result);
      const changed = !same(draft, row.public);
      if (changed || result.authority_version !== row.authority_version) {
        if (changed) need(result.authority_version > row.authority_version, 'POPX_AUTHORITY_VERSION_CONFLICT');
        const next = { ...row, status: result.status, authority_version: result.authority_version, version: row.version + (changed ? 1 : 0) };
        next.public = { ...draft, version: next.version };
        await this.store.updateTicket(tx, row, next);
      }
    }
    return settled;
  }
  async snapshot(tx, actor, lease, now) {
    const previous = await this.store.ownerView(tx, actor.userId);
    if (previous) {
      need(previous.account_scope === actor.account_scope, 'POPX_OWNER_SCOPE_CHANGED', 401);
      need(now >= previous.snapshot.server_now, 'POPX_SERVER_CLOCK_REGRESSION');
    }
    const tickets = await this.store.current(tx, actor.userId), wallet = await this.wallet.read(tx, actor.userId);
    const facts = { protocol: PROTOCOL, game_id: GAME_ID, ...this.model, authenticated: true, currency: 'ETB', account_scope: actor.account_scope, sessionId: actor.sessionId,
      server_now: now, release_ready: await this.allowed(tx, actor.userId, lease), capabilities: { shared_rounds: true, ticket_slots: 2, server_auto_cashout: true, idempotent_recovery: true },
      wallet, round: copy(lease.view.round), bet_window: copy(lease.view.bet_window), limits: copy(lease.view.limits), tickets: tickets.map(publicTicket) };
    const fingerprint = hash({ ...facts, server_now: 0 });
    const revision = previous ? previous.revision + (previous.fingerprint === fingerprint ? 0 : 1) : 1;
    need(isInteger(revision, 1), 'POPX_VIEW_REVISION_OVERFLOW');
    const value = validateSnapshot({ ...facts, revision }, this.model);
    if (previous) mergeSnapshot({ ...previous.snapshot, sessionId: actor.sessionId }, value);
    await this.store.saveView(tx, actor.userId, actor.account_scope, revision, fingerprint, value);
    return value;
  }
  async state(actor) {
    validateActor(actor);
    return this.wallet.transaction(actor.userId, async tx => {
      const now = this.clock(), { lease, active } = await this.prepare(tx, actor.userId, now);
      await this.synchronize(tx, actor.userId, lease, active, now);
      return this.snapshot(tx, actor, lease, now);
    });
  }
  async planPlace(tx, actor, command, lease, now) {
    reject(await this.allowed(tx, actor.userId, lease), 'GAME_RELEASE_NOT_READY');
    const window = lease.view.bet_window;
    reject(window && window.round_id === command.round_id && window.sequence === command.round_sequence && window.version === command.expected_round_version && now < window.closes_at, 'POPX_BETTING_CLOSED');
    try { validateDraft({ stake: command.stake, auto_cashout_bps: command.auto_cashout_bps }, lease.view.limits); }
    catch (error) { throw new Rejection(error.code); }
    reject(await this.admission.assertNoForeignActive(tx, actor.userId) === true, 'POPX_OTHER_ACTIVE_GAME');
    reject(!await this.store.roundSlot(tx, actor.userId, command.round_id, command.slot), 'POPX_SLOT_ALREADY_USED');
    const active = await this.store.active(tx, actor.userId);
    reject(!active.some(row => row.slot === command.slot), 'POPX_SLOT_ACTIVE');
    const quote = await lease.place({ round_id: command.round_id, round_sequence: command.round_sequence, expected_round_version: command.expected_round_version,
      slot: command.slot, stake_minor: String(minor(command.stake)), auto_cashout_bps: command.auto_cashout_bps });
    need(quote && quote.round_id === command.round_id && quote.round_sequence === command.round_sequence && quote.authority_version === command.expected_round_version && quote.status === 'queued' &&
      isInteger(quote.expires_at, window.closes_at) && typeof quote.cancel_allowed === 'boolean', 'POPX_AUTHORITY_PLACE_QUOTE');
    const stake = minor(command.stake), liability = amount(quote.liability_minor);
    need(liability >= stake, 'POPX_AUTHORITY_REFUND_RESERVE');
    const balance = await this.wallet.balance(tx, actor.userId), house = await this.wallet.balance(tx, 'house');
    reject(balance >= stake, 'INSUFFICIENT_FUNDS');
    reject(house + stake >= liability, 'BANKROLL_CAPACITY_UNAVAILABLE');
    const maximum = await this.wallet.maximumBalance(tx, actor.userId);
    const outstanding = active.reduce((sum, row) => sum + amount(row.liability_minor), 0n);
    reject(maximum === null || balance - stake + outstanding + liability <= maximum, 'POTENTIAL_PAYOUT_EXCEEDS_ACCOUNT_LIMIT');
    return { quote, stake, liability, closesAt: window.closes_at };
  }
  async place(tx, actor, command, plan, now) {
    // A delayed authority/preflight cannot backdate a new ticket into a closed
    // window. This check throws outside the terminal-rejection catch, so any
    // later storage error remains uncertain until serialized recovery proves it.
    now = this.clock();
    need(now < plan.closesAt, 'POPX_BETTING_CLOSED', 409);
    const id = this.uuid(), entryId = this.uuid(), reserve = `px:${id}`;
    const row = { id, user_id: actor.userId, slot: command.slot, round_id: command.round_id, round_sequence: command.round_sequence, ...this.model,
      accepted_request_id: command.request_id, reserve_wallet: reserve, stake_minor: String(plan.stake), liability_minor: String(plan.liability), auto_cashout_bps: command.auto_cashout_bps,
      status: 'queued', version: 0, authority_version: plan.quote.authority_version, expires_at: plan.quote.expires_at, created_at: now, settled_at: null };
    row.public = this.assessmentPublic(row, { status: 'queued', cashout_minor: null, payout_minor: null, cancel_allowed: plan.quote.cancel_allowed, cashout_allowed: false });
    const before = await this.wallet.read(tx, actor.userId);
    // This reserve is a canonical sw_rebuild wallet, following the recovered
    // native/library reservation pattern. It is not a player balance substitute.
    await this.wallet.createReserve(tx, reserve);
    need(this.clock() < plan.closesAt, 'POPX_BETTING_CLOSED', 409);
    await this.wallet.move(tx, actor.userId, 'house', plan.stake, entryId, actor.userId, 'casino_bet', GAME_ID);
    await this.wallet.move(tx, 'house', reserve, plan.liability, `px:${id}:reserve`, actor.userId, 'casino_reserve', GAME_ID);
    await this.store.insertTicket(tx, row);
    await this.wallet.changed(tx, actor.userId, 'casino.popx.bet', id, { game: GAME_ID, model_version: row.model_version, model_sha256: row.model_sha256,
      round_id: row.round_id, round_sequence: row.round_sequence, slot: row.slot, request_id: command.request_id, stake_minor: row.stake_minor, liability_minor: row.liability_minor, transfer_id: entryId });
    const after = await this.wallet.read(tx, actor.userId);
    need(minor(before.balance) - plan.stake === minor(after.balance) && after.revision > before.revision, 'POPX_CANONICAL_BET_RECEIPT');
    return { row, receipt: { entry_id: entryId, request_id: command.request_id, ticket_id: id, round_id: row.round_id, revision: after.revision,
      currency: 'ETB', balance_before: before.balance, balance_after: after.balance, debit: command.stake, credit: '0.00' } };
  }
  async planExisting(tx, actor, command, before, lease) {
    reject(before && before.id === command.ticket_id && before.slot === command.slot && before.round_id === command.round_id && before.round_sequence === command.round_sequence, 'POPX_TICKET_NOT_FOUND');
    reject(before.version === command.expected_ticket_version, 'POPX_TICKET_VERSION_CHANGED');
    const row = await this.store.byId(tx, actor.userId, command.ticket_id);
    reject(row && live(row), 'POPX_TICKET_ALREADY_SETTLED');
    if (command.action === 'cancel') {
      reject(row.status === 'queued' && row.public.allowed_actions.includes('cancel'), 'POPX_CANCELLATION_CLOSED');
      return { row, result: { status: 'cancelled', payout_minor: row.stake_minor, authority_version: row.authority_version,
        event_id: `cancel:${command.request_id}`, reason: 'queued_cancel' } };
    }
    reject(row.status === 'active' && row.public.allowed_actions.includes('cashout'), 'POPX_CASHOUT_UNAVAILABLE');
    const result = validateAssessment(await lease.collect(copy(row)), row, this.model, { collect: true });
    need(result.authority_version === row.authority_version && money(result.payout_minor) === row.public.cashout_amount, 'POPX_CASHOUT_QUOTE_CHANGED');
    return { row, result };
  }
  ack(actor, command, digest, response, snapshot, replayed) {
    const result = { protocol: PROTOCOL, game_id: GAME_ID, ...this.model, account_scope: actor.account_scope, sessionId: actor.sessionId, currency: 'ETB',
      request_id: command.request_id, request_digest: digest, replayed, ...copy(response), snapshot };
    return validateAck(result, { command, request_digest: digest }, this.model, actor.sessionId);
  }
  async action(actor, raw) {
    validateActor(actor);
    need(raw && typeof raw === 'object' && !Array.isArray(raw), 'POPX_COMMAND_REQUIRED', 422);
    need(raw.replayOnly === undefined || raw.replayOnly === true, 'POPX_REPLAY_FLAG', 422);
    const commandInput = { ...raw }; delete commandInput.replayOnly;
    const command = validateCommand(commandInput, this.model, actor.account_scope), digest = hash(command), replayOnly = raw.replayOnly === true;
    return this.wallet.transaction(actor.userId, async tx => {
      // Canonical account serialization protects both the original and replay-
      // only miss tombstone. A late original can never revive that request ID.
      const existing = await this.store.request(tx, actor.userId, command.request_id);
      if (existing) need(existing.request_digest === digest, 'REQUEST_ID_CONFLICT', 409);
      const started = this.clock(), { lease, active } = await this.prepare(tx, actor.userId, started, existing || replayOnly ? [] : [command.round_id]);
      const now = this.clock();
      const before = existing || replayOnly || command.action === 'place' ? null : await this.store.byId(tx, actor.userId, command.ticket_id);
      await this.synchronize(tx, actor.userId, lease, active, now);
      if (existing) return this.ack(actor, command, digest, existing.response, await this.snapshot(tx, actor, lease, now), true);
      let response;
      if (replayOnly) response = { disposition: 'rejected', terminal: true, ticket: null, wallet_receipt: null, error: { code: 'POPX_REQUEST_NOT_ACCEPTED' } };
      else {
        let plan;
        try { plan = command.action === 'place' ? await this.planPlace(tx, actor, command, lease, now) : await this.planExisting(tx, actor, command, before, lease); }
        catch (error) {
          if (!(error instanceof Rejection)) throw error;
          response = { disposition: 'rejected', terminal: true, ticket: null, wallet_receipt: null, error: { code: error.code } };
        }
        if (!response) {
          // Deliberately outside the business-rejection catch: any failure after
          // a wallet move rolls back the entire canonical transaction, including
          // the ticket and receipt. It must remain uncertain to the client.
          const accepted = command.action === 'place' ? await this.place(tx, actor, command, plan, now) :
            await this.settle(tx, plan.row, plan.result, now, { requestId: command.request_id, entryId: this.uuid() });
          response = { disposition: 'accepted', terminal: true, ticket: publicTicket(accepted.row), wallet_receipt: accepted.receipt, error: null };
        }
      }
      await this.store.saveRequest(tx, actor.userId, command, digest, response, now);
      return this.ack(actor, command, digest, response, await this.snapshot(tx, actor, lease, now), false);
    });
  }
  async settleUser(user) {
    need(typeof user === 'string' && user.length > 0 && user.length <= 100, 'POPX_USER_REQUIRED');
    return this.wallet.transaction(user, async tx => {
      const now = this.clock(), { lease, active } = await this.prepare(tx, user, now);
      return { userId: user, settled: await this.synchronize(tx, user, lease, active, now) };
    }, { requireActive: false });
  }
  async reconcile(limit = 50) {
    need(isInteger(limit, 1) && limit <= 100 && this.sql, 'POPX_RECONCILE_CONFIG');
    const users = await this.store.activeUsers(this.sql, limit);
    let settled = 0; const failures = [];
    for (const user of users) {
      try { settled += (await this.settleUser(user)).settled; }
      catch (error) { failures.push({ code: /^[A-Z][A-Z0-9_]{0,95}$/.test(error?.code ?? '') ? error.code : 'POPX_SETTLEMENT_FAILED' }); }
    }
    return { scannedUsers: users.length, settled, ...(failures.length ? { failedUsers: failures.length, failures } : {}) };
  }
}

/** Explicit host-owned scheduler; importing this file never starts a timer. */
export function createPopXReconciler(service, { intervalMs = 250, setTimer = setTimeout, clearTimer = clearTimeout, onError = () => {} } = {}) {
  need(isInteger(intervalMs, 25) && intervalMs <= 60000 && typeof service?.reconcile === 'function', 'POPX_RECONCILE_CONFIG');
  let running = false, timer = null, inFlight = null;
  const tick = async () => {
    if (!running || inFlight) return;
    try {
      inFlight = Promise.resolve().then(() => service.reconcile()); const result = await inFlight;
      if (result?.failedUsers) throw serverError('POPX_RECONCILE_PARTIAL_FAILURE', 503, { failedUsers: result.failedUsers });
    }
    catch (error) { try { onError(error); } catch { /* The host error reporter must not stop recovery scheduling. */ } }
    finally { inFlight = null; if (running) timer = setTimer(tick, intervalMs); }
  };
  return Object.freeze({ start() { if (!running) { running = true; void tick(); } }, async stop() { running = false; if (timer !== null) clearTimer(timer); timer = null; if (inFlight) await inFlight.catch(() => {}); }, get running() { return running; } });
}
