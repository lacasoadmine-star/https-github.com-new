import { GAME_ID, UUID, HASH, modelIdentity, copy } from '../shared-round-contract.mjs';

export const NATIVE_PRESENTATION = 'popx-native-9-plus-multiplier-coin/v1';
export const NATIVE_ORDINARY_SYMBOLS = Object.freeze(['popx_blueberry', 'popx_raspberry', 'popx_orange', 'popx_kiwi', 'popx_heart', 'popx_cylinder', 'popx_cube', 'popx_star', 'popx_flower']);
export const NATIVE_MULTIPLIER_SYMBOL = 'popx_multiplier_coin';
export const TERMINAL = new Set(['cancelled', 'cashed_out', 'lost']);
export const serverError = (code, status = 409, details = {}) => Object.assign(new Error(code), { code, status, ...details });
export function need(value, code, status = 500) { if (!value) throw serverError(code, status); }
export const isInteger = (value, min = 0) => Number.isSafeInteger(value) && value >= min;
export function amount(value) {
  need(typeof value === 'string' && /^(0|[1-9]\d{0,14})$/.test(value), 'POPX_INVALID_AUTHORITY_MONEY');
  return BigInt(value);
}
export function money(value) {
  const n = BigInt(value);
  need(n >= 0n && n <= 999999999999999n, 'POPX_MONEY_RANGE');
  return `${n / 100n}.${String(n % 100n).padStart(2, '0')}`;
}

/** No evaluator, weights, RNG or provider model is supplied by this module. */
export function nativeDescriptor(authority, pin) {
  if (!authority || typeof authority.lock !== 'function') throw serverError('GAME_RELEASE_NOT_READY', 503);
  const d = authority.descriptor;
  const ordinary = d?.symbols?.ordinary, coin = d?.symbols?.multiplier_coin;
  need(d?.game_id === GAME_ID && d.model_version === pin.model_version && d.model_sha256 === pin.model_sha256,
    'POPX_AUTHORITY_MODEL_MISMATCH', 503);
  need(d.presentation === NATIVE_PRESENTATION && Array.isArray(ordinary) && ordinary.length === 9 && new Set(ordinary).size === 9 &&
    ordinary.every(s => NATIVE_ORDINARY_SYMBOLS.includes(s)) && coin === NATIVE_MULTIPLIER_SYMBOL,
  'POPX_NATIVE_COIN_AUTHORITY_REQUIRED', 503);
  need(d.model_version !== 'library74-v1:official72-popx-r3' && d.implementation !== 'independent-single-player-cascade-crash-v1' &&
    d.shared_rounds === true && d.ticket_slots === 2 && d.server_auto_cashout === true && d.recoverable_auto_cashout === true &&
    d.idempotent_recovery === true && d.rows === 5 && d.columns === 6, 'POPX_SHARED_AUTHORITY_REQUIRED', 503);
  return Object.freeze({ ...copy(d), ...modelIdentity(pin) });
}

export function validateNativeBoard(round, descriptor) {
  if (round === null) return;
  need(UUID.test(round.round_id ?? '') && isInteger(round.sequence) && isInteger(round.version), 'POPX_AUTHORITY_ROUND_IDENTITY');
  if (round.board === null) return;
  const allowed = new Set([...descriptor.symbols.ordinary, descriptor.symbols.multiplier_coin]);
  need(Array.isArray(round.board) && round.board.length === 5 && round.board.every(row => Array.isArray(row) && row.length === 6 && row.every(s => allowed.has(s))), 'POPX_NATIVE_BOARD_SYMBOLS');
  const values = round.coin_values;
  const hasCoin = round.board.some(row => row.includes(descriptor.symbols.multiplier_coin));
  if (hasCoin || values !== undefined) {
    need(Array.isArray(values) && values.length === 5 && values.every(row => Array.isArray(row) && row.length === 6), 'POPX_NATIVE_COIN_VALUES');
    for (let y = 0; y < 5; y++) for (let x = 0; x < 6; x++) {
      need(round.board[y][x] === descriptor.symbols.multiplier_coin ? isInteger(values[y][x], 1) : values[y][x] === null, 'POPX_NATIVE_COIN_VALUES');
    }
  }
}

export async function lockAuthority(authority, pin, tx, { now, roundIds, userId }) {
  const descriptor = nativeDescriptor(authority, pin);
  const ids = [...new Set(roundIds)].sort();
  need(ids.every(id => UUID.test(id)), 'POPX_AUTHORITY_ROUND_IDENTITY');
  // The injected authority may lock its own round rows in stable order. It must
  // never acquire another player's lock or perform a wallet mutation here.
  const lease = await authority.lock(tx, { now, roundIds: ids, userId });
  need(lease && typeof lease.place === 'function' && typeof lease.assess === 'function' && typeof lease.collect === 'function' &&
    lease.view && typeof lease.ready === 'boolean', 'POPX_AUTHORITY_LEASE');
  validateNativeBoard(lease.view.round, descriptor);
  return { descriptor, lease };
}

export function validateAssessment(value, ticket, pin, { collect = false } = {}) {
  need(value && value.round_id === ticket.round_id && value.round_sequence === ticket.round_sequence &&
    value.model_version === pin.model_version && value.model_sha256 === pin.model_sha256 && isInteger(value.authority_version, ticket.authority_version), 'POPX_AUTHORITY_TICKET_IDENTITY');
  need(typeof value.event_id === 'string' && /^[A-Za-z0-9:._/-]{1,128}$/.test(value.event_id), 'POPX_AUTHORITY_EVENT_REQUIRED');
  need(['queued', 'active', 'cashed_out', 'lost'].includes(value.status) && (ticket.status !== 'active' || value.status !== 'queued'), 'POPX_AUTHORITY_TICKET_STATE');
  const cap = amount(ticket.liability_minor);
  const payout = value.payout_minor === null ? null : amount(value.payout_minor);
  const quote = value.cashout_minor === null ? null : amount(value.cashout_minor);
  need(typeof value.cancel_allowed === 'boolean' && typeof value.cashout_allowed === 'boolean', 'POPX_AUTHORITY_ACTIONS');
  need(!value.cancel_allowed || value.status === 'queued', 'POPX_AUTHORITY_CANCEL_STATE');
  need(!value.cashout_allowed || value.status === 'active' && quote !== null && quote > 0n, 'POPX_AUTHORITY_COLLECT_STATE');
  need(quote === null || quote <= cap, 'POPX_PAYOUT_EXCEEDS_RESERVED_LIABILITY');
  if (value.status === 'lost' || value.status === 'cashed_out') {
    need(payout !== null && payout <= cap && quote === null && !value.cancel_allowed && !value.cashout_allowed, 'POPX_AUTHORITY_SETTLEMENT');
    need(value.status !== 'lost' || payout === 0n && value.reason === 'round_lost', 'POPX_AUTHORITY_LOSS');
    if (value.status === 'cashed_out') need(payout > 0n && (collect ? value.reason === 'manual_cashout' : value.reason === 'auto_cashout' && ticket.auto_cashout_bps !== null), 'POPX_AUTHORITY_CASHOUT_REASON');
  } else need(payout === null && !collect, 'POPX_AUTHORITY_UNSETTLED');
  if (collect) need(value.status === 'cashed_out', 'POPX_AUTHORITY_COLLECT_STATE');
  return copy(value);
}

export function validateActor(actor) {
  need(actor && typeof actor.userId === 'string' && actor.userId.length > 0 && actor.userId.length <= 100 && HASH.test(actor.account_scope ?? '') && HASH.test(actor.sessionId ?? ''), 'POPX_AUTHENTICATION_REQUIRED', 401);
  return actor;
}
