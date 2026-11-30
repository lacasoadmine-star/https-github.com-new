// Deterministic UI receipts only. This module refuses every production origin.
// It is not an operator game model, balance service, or deployable account route.
import { PROTOCOL, GAME_ID, copy, commandDigest, validateCommand, minor } from './shared-round-contract.mjs';

export const FIXTURE_ORIGIN = 'https://popx-resume72-qa.invalid';
export const FIXTURE_MODEL = Object.freeze({ model_version: 'isolated-popx-browser-v1', model_sha256: 'a'.repeat(64) });
const symbols = ['popx_blueberry', 'popx_raspberry', 'popx_orange', 'popx_kiwi', 'popx_heart', 'popx_cylinder', 'popx_cube', 'popx_star', 'popx_flower'];
const id = n => '70000000-0000-4000-8000-' + String(n).padStart(12, '0');
const money = n => `${n / 100n}.${String(n % 100n).padStart(2, '0')}`;
const need = (ok, name) => { if (!ok) throw Error(name); };

export function createBrowserFixture({ origin = globalThis.location?.origin } = {}) {
  need(origin === FIXTURE_ORIGIN, 'FIXTURE_ORIGIN_REQUIRED');
  let sequence = 1, receiptId = 1000, nextBehavior = null;
  const calls = [], responses = new Map(), deferred = new Map();
  const initialBoard = () => Array.from({ length: 5 }, (_, row) => Array.from({ length: 6 }, (_, col) => symbols[(row * 6 + col) % 9]));
  const board = initialBoard(), coins = Array.from({ length: 5 }, () => Array(6).fill(null));
  board[0][0] = board[0][1] = 'popx_multiplier_coin'; coins[0][0] = 50000; coins[0][1] = 600000;
  let current = {
    protocol: PROTOCOL, game_id: GAME_ID, ...FIXTURE_MODEL, authenticated: true, currency: 'ETB', account_scope: 'b'.repeat(64), sessionId: 'c'.repeat(64),
    revision: 1, server_now: Date.now(), release_ready: true,
    capabilities: { shared_rounds: true, ticket_slots: 2, server_auto_cashout: true, idempotent_recovery: true },
    wallet: { revision: 1, balance: '100.00' },
    round: { round_id: id(sequence), sequence, version: 0, phase: 'betting', board, coin_values: coins, multiplier_bps: 10000, next_event_at: Date.now() + 120000 },
    bet_window: { round_id: id(sequence), sequence, version: 0, kind: 'current', closes_at: Date.now() + 120000 },
    limits: { min_stake: '1.00', max_stake: '20.00', step_stake: '1.00', min_auto_cashout_bps: 10100, max_auto_cashout_bps: 1000000 }, tickets: [],
  };
  const snapshot = () => ({ ...copy(current), server_now: Date.now() });
  async function responseFor(command, patch = {}) {
    return { protocol: PROTOCOL, game_id: GAME_ID, ...FIXTURE_MODEL, currency: 'ETB', account_scope: current.account_scope, sessionId: current.sessionId,
      request_id: command.request_id, request_digest: await commandDigest(command), disposition: 'rejected', terminal: true, replayed: false,
      snapshot: snapshot(), ticket: null, wallet_receipt: null, error: { code: 'BET_WINDOW_CLOSED' }, ...patch };
  }
  function changeWallet(balance) { current = { ...current, revision: current.revision + 1, wallet: { revision: current.wallet.revision + 1, balance } }; }
  async function action(raw) {
    const { replayOnly = false, ...input } = raw;
    const command = validateCommand(input, FIXTURE_MODEL, current.account_scope);
    need(command.account_scope === current.account_scope, 'FIXTURE_OWNER');
    calls.push({ request_id: command.request_id, action: command.action, slot: command.slot, replayOnly, at: performance.now() });
    if (responses.has(command.request_id)) {
      const old = responses.get(command.request_id); need(old.request_digest === await commandDigest(command), 'FIXTURE_REPLAY_CONFLICT');
      return { ...copy(old), replayed: true, snapshot: snapshot() };
    }
    if (replayOnly) { const value = await responseFor(command, { error: { code: 'REQUEST_NOT_ACCEPTED' } }); responses.set(command.request_id, value); return value; }
    const behavior = nextBehavior; nextBehavior = null;
    if (behavior?.reject) { const value = await responseFor(command); responses.set(command.request_id, value); return value; }
    const original = current.tickets.find(ticket => ticket.ticket_id === command.ticket_id);
    let ticket;
    if (command.action === 'place') {
      need(current.round.phase === 'betting' && current.bet_window?.round_id === command.round_id, 'FIXTURE_WINDOW_CLOSED');
      need(!current.tickets.some(item => item.slot === command.slot && item.round_id === command.round_id), 'FIXTURE_SLOT_USED');
      ticket = { ticket_id: id(++receiptId), accepted_request_id: command.request_id, round_id: command.round_id, round_sequence: command.round_sequence, slot: command.slot,
        version: 0, status: 'queued', stake: command.stake, auto_cashout_bps: command.auto_cashout_bps, cashout_amount: null, payout: null, allowed_actions: ['cancel'] };
    } else {
      need(original && original.allowed_actions.includes(command.action), 'FIXTURE_ACTION_NOT_ALLOWED');
      ticket = { ...copy(original), version: original.version + 1, status: command.action === 'cancel' ? 'cancelled' : 'cashed_out',
        payout: command.action === 'cancel' ? original.stake : original.cashout_amount, cashout_amount: null, allowed_actions: [] };
    }
    const before = current.wallet.balance, debit = command.action === 'place' ? ticket.stake : '0.00', credit = command.action === 'place' ? '0.00' : ticket.payout;
    const after = money(minor(before) - minor(debit) + minor(credit));
    changeWallet(after); current.tickets = [...current.tickets.filter(item => item.slot !== command.slot), ticket];
    const value = await responseFor(command, { disposition: 'accepted', error: null, ticket: copy(ticket), wallet_receipt: {
      entry_id: id(++receiptId), request_id: command.request_id, ticket_id: ticket.ticket_id, round_id: ticket.round_id, currency: 'ETB', revision: current.wallet.revision,
      balance_before: before, balance_after: after, debit, credit,
    } });
    responses.set(command.request_id, value);
    if (behavior?.hold) await new Promise(resolve => deferred.set(behavior.hold, resolve));
    else if (behavior?.delayMs) await new Promise(resolve => setTimeout(resolve, behavior.delayMs));
    return copy(value);
  }
  function running() {
    need(current.round.phase === 'betting', 'FIXTURE_ROUND_PHASE');
    current = { ...current, revision: current.revision + 1, bet_window: null,
      round: { ...current.round, phase: 'running', version: current.round.version + 1, next_event_at: Date.now() + 60000 },
      tickets: current.tickets.map(ticket => ticket.status === 'queued' ? { ...ticket, version: ticket.version + 1, status: 'active', cashout_amount: money(minor(ticket.stake) * 2n), allowed_actions: ['cashout'] } : ticket) };
  }
  function cascade() {
    need(current.round.phase === 'running', 'FIXTURE_ROUND_PHASE');
    const old = current.round, nextBoard = [symbols.slice(0, 6), ...old.board.slice(0, 4).map(row => [...row])];
    const values = [Array(6).fill(null), ...old.coin_values.slice(0, 4).map(row => [...row])];
    const removedPositions = Array.from({ length: 6 }, (_, col) => ({ row: 4, col })), survivorMoves = [];
    for (let row = 0; row < 4; row++) for (let col = 0; col < 6; col++) survivorMoves.push({ from: { row, col }, to: { row: row + 1, col }, symbolId: old.board[row][col] });
    current = { ...current, revision: current.revision + 1, round: { ...old, version: old.version + 1, board: nextBoard, coin_values: values, multiplier_bps: 20000,
      transition: { kind: 'cascade', from_version: old.version, to_version: old.version + 1, removedPositions, survivorMoves } } };
  }
  function nextRound() {
    need(current.tickets.every(t => !['queued', 'active'].includes(t.status)), 'FIXTURE_TICKETS_PENDING');
    sequence++; const now = Date.now(), roundId = id(sequence);
    current = { ...current, revision: current.revision + 1, tickets: [],
      round: { round_id: roundId, sequence, version: 0, phase: 'betting', board: initialBoard(), coin_values: Array.from({ length: 5 }, () => Array(6).fill(null)), multiplier_bps: 10000, next_event_at: now + 120000 },
      bet_window: { round_id: roundId, sequence, version: 0, kind: 'current', closes_at: now + 120000 } };
  }
  function ticketActions({ slot, actions }) {
    const ticket = current.tickets.find(value => value.slot === slot);
    need(ticket && Array.isArray(actions) && actions.every(action => action === 'cancel' && ticket.status === 'queued' || action === 'cashout' && ticket.status === 'active'), 'FIXTURE_TICKET_ACTIONS');
    current = { ...current, revision: current.revision + 1, tickets: current.tickets.map(value => value.slot === slot ? { ...value, version: value.version + 1, allowed_actions: [...actions] } : value) };
  }
  function cashoutWindow({ durationMs }) {
    need(current.round.phase === 'running' && Number.isSafeInteger(durationMs) && durationMs > 0 && durationMs <= 60000, 'FIXTURE_PRESENTATION_WINDOW');
    const now = Date.now(), { transition, ...round } = current.round;
    current = { ...current, revision: current.revision + 1,
      round: { ...round, version: round.version + 1, next_event_at: now + durationMs,
        cashout_window: { opens_at: now, closes_at: now + durationMs } } };
  }
  return Object.freeze({ snapshot, action, running, cascade, nextRound, ticketActions, cashoutWindow, calls, model: FIXTURE_MODEL,
    behavior: value => { need(nextBehavior === null, 'FIXTURE_BEHAVIOR_ALREADY_SET'); nextBehavior = copy(value); },
    release: name => { need(deferred.has(name), 'FIXTURE_HOLD_MISSING'); deferred.get(name)(); deferred.delete(name); },
    externalBalance: value => { minor(value); changeWallet(value); },
    diagnostics: () => ({ productionTransactions: 0, fixtureCalls: calls.length, acceptedCommands: [...responses.values()].filter(r => r.disposition === 'accepted').length,
      balance: current.wallet.balance, revision: current.revision, walletRevision: current.wallet.revision, heldResponses: [...deferred.keys()], ticketStates: current.tickets.map(t => ({ slot: t.slot, status: t.status })) }),
  });
}
