/** PopX's proposed shared-round wire contract. No outcome generator or wallet. */
export const PROTOCOL = 'zplay.popx.shared-rounds/v1';
export const GAME_ID = 'zplay72_popx_v1';
export const JOURNAL_SCHEMA = 'zplay/popx/shared-round-request/v1';
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export const HASH = /^[0-9a-f]{64}$/;
const MONEY = /^(0|[1-9]\d{0,12})\.\d{2}$/;
const TERMINAL = new Set(['cashed_out', 'cancelled', 'lost']);

export function fail(code, details = {}) { return Object.assign(new Error(code), { code, ...details }); }
function need(test, code) { if (!test) throw fail(code); }
export const copy = value => JSON.parse(JSON.stringify(value));
export function freeze(value) {
  if (value && typeof value === 'object') { Object.values(value).forEach(freeze); Object.freeze(value); }
  return value;
}
export function canonical(value) {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  if (value && typeof value === 'object') return '{' + Object.keys(value).sort().map(key => JSON.stringify(key) + ':' + canonical(value[key])).join(',') + '}';
  return JSON.stringify(value);
}
export const same = (a, b) => canonical(a) === canonical(b);
export function minor(value) {
  need(typeof value === 'string' && MONEY.test(value), 'POPX_INVALID_MONEY');
  return BigInt(value.replace('.', ''));
}
function integer(value, minimum = 0) { return Number.isSafeInteger(value) && value >= minimum; }
function object(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }
export function slotNumber(value) { need(value === 1 || value === 2, 'POPX_INVALID_SLOT'); return value; }
export function modelIdentity(value) {
  need(object(value) && typeof value.model_version === 'string' && /^[A-Za-z0-9:._/-]{1,128}$/.test(value.model_version) && HASH.test(value.model_sha256 ?? ''), 'POPX_MODEL_PIN_REQUIRED');
  return freeze({ model_version: value.model_version, model_sha256: value.model_sha256 });
}
function identity(raw, model) {
  need(raw?.protocol === PROTOCOL && raw.game_id === GAME_ID, 'POPX_PROTOCOL_IDENTITY');
  need(raw.model_version === model.model_version && raw.model_sha256 === model.model_sha256, 'POPX_MODEL_MISMATCH');
}
export function validateTicket(ticket) {
  need(object(ticket) && UUID.test(ticket.ticket_id ?? '') && UUID.test(ticket.accepted_request_id ?? '') && UUID.test(ticket.round_id ?? ''), 'POPX_TICKET_IDENTITY');
  slotNumber(ticket.slot);
  need(integer(ticket.version) && integer(ticket.round_sequence) && ['queued', 'active', ...TERMINAL].includes(ticket.status), 'POPX_TICKET_STATE');
  need(minor(ticket.stake) > 0n, 'POPX_TICKET_STAKE');
  need(ticket.auto_cashout_bps === null || integer(ticket.auto_cashout_bps, 10000), 'POPX_TICKET_AUTO_CASHOUT');
  if (ticket.cashout_amount !== null) minor(ticket.cashout_amount);
  if (ticket.payout !== null) minor(ticket.payout);
  need(Array.isArray(ticket.allowed_actions) && new Set(ticket.allowed_actions).size === ticket.allowed_actions.length && ticket.allowed_actions.every(action => ['cancel', 'cashout'].includes(action)), 'POPX_TICKET_ACTIONS');
  need(!ticket.allowed_actions.includes('cancel') || ticket.status === 'queued', 'POPX_TICKET_CANCEL_STATE');
  need(!ticket.allowed_actions.includes('cashout') || ticket.status === 'active' && ticket.cashout_amount !== null, 'POPX_TICKET_CASHOUT_STATE');
  if (TERMINAL.has(ticket.status)) need(ticket.allowed_actions.length === 0 && ticket.payout !== null && ticket.cashout_amount === null, 'POPX_TICKET_TERMINAL');
  else need(ticket.payout === null, 'POPX_TICKET_UNSETTLED');
  if (ticket.status === 'lost') need(minor(ticket.payout) === 0n, 'POPX_TICKET_LOSS');
  if (ticket.status === 'cancelled') need(ticket.payout === ticket.stake, 'POPX_TICKET_REFUND');
  return ticket;
}
export function validateSnapshot(raw, model) {
  identity(raw, model);
  need(raw.authenticated === true && raw.currency === 'ETB' && HASH.test(raw.account_scope ?? '') && HASH.test(raw.sessionId ?? ''), 'POPX_SESSION_REQUIRED');
  need(integer(raw.revision) && integer(raw.server_now) && typeof raw.release_ready === 'boolean', 'POPX_SNAPSHOT_VERSION');
  need(raw.capabilities?.shared_rounds === true && raw.capabilities.ticket_slots === 2 && raw.capabilities.server_auto_cashout === true && raw.capabilities.idempotent_recovery === true, 'POPX_SHARED_ROUND_CAPABILITY_REQUIRED');
  need(object(raw.wallet) && integer(raw.wallet.revision), 'POPX_WALLET_REVISION'); minor(raw.wallet.balance);
  const limits = raw.limits;
  need(object(limits), 'POPX_LIMITS_REQUIRED');
  need(minor(limits.min_stake) > 0n && minor(limits.max_stake) >= minor(limits.min_stake) && minor(limits.step_stake) > 0n, 'POPX_STAKE_LIMITS');
  need(integer(limits.min_auto_cashout_bps, 10000) && integer(limits.max_auto_cashout_bps, limits.min_auto_cashout_bps), 'POPX_AUTO_CASHOUT_LIMITS');
  if (raw.round !== null) {
    const round = raw.round;
    need(object(round) && UUID.test(round.round_id ?? '') && integer(round.sequence) && integer(round.version) && ['betting', 'running', 'settled'].includes(round.phase), 'POPX_ROUND_STATE');
    need(integer(round.multiplier_bps, round.phase === 'settled' ? 0 : 10000) && (round.next_event_at === null || integer(round.next_event_at)), 'POPX_ROUND_TIMING');
    // Presentation timing is optional and comes from the native round authority.
    // It never grants a ticket action or replaces that ticket's allowed_actions.
    if (round.cashout_window !== undefined && round.cashout_window !== null) {
      const window = round.cashout_window;
      need(round.phase === 'running' && object(window) && same(Object.keys(window).sort(), ['closes_at', 'opens_at']) &&
        integer(window.opens_at) && integer(window.closes_at) && window.closes_at > window.opens_at, 'POPX_CASHOUT_WINDOW');
    }
    need(round.board === null || Array.isArray(round.board) && round.board.length === 5 && round.board.every(row => Array.isArray(row) && row.length === 6 && row.every(symbol => typeof symbol === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(symbol))), 'POPX_BOARD_SHAPE');
    if (round.coin_values !== undefined) need(round.board !== null && Array.isArray(round.coin_values) && round.coin_values.length === 5 && round.coin_values.every(row => Array.isArray(row) && row.length === 6 && row.every(value => value === null || integer(value, 10000))), 'POPX_COIN_VALUES');
    if (round.stage_multiplier_bps !== undefined && round.stage_multiplier_bps !== null) need(integer(round.stage_multiplier_bps), 'POPX_STAGE_MULTIPLIER');
    if (round.transition !== undefined && round.transition !== null) {
      const event = round.transition;
      need(event.kind === 'cascade' && integer(event.from_version) && event.to_version === round.version && event.from_version < event.to_version && Array.isArray(event.removedPositions) && event.removedPositions.length <= 30 && Array.isArray(event.survivorMoves) && event.survivorMoves.length <= 30, 'POPX_TRANSITION_SHAPE');
    }
  }
  if (raw.bet_window !== null) {
    const window = raw.bet_window;
    need(object(window) && UUID.test(window.round_id ?? '') && integer(window.sequence) && integer(window.version) && integer(window.closes_at) && ['current', 'next'].includes(window.kind), 'POPX_BET_WINDOW');
    need(raw.round !== null, 'POPX_BET_WINDOW_ROUND');
    if (window.kind === 'current') need(raw.round.phase === 'betting' && window.round_id === raw.round.round_id && window.sequence === raw.round.sequence && window.version === raw.round.version, 'POPX_CURRENT_WINDOW_IDENTITY');
    else need(window.sequence > raw.round.sequence && window.round_id !== raw.round.round_id, 'POPX_NEXT_WINDOW_IDENTITY');
  }
  need(Array.isArray(raw.tickets) && raw.tickets.length <= 2, 'POPX_TICKET_SLOTS');
  const slots = new Set(), ids = new Set();
  for (const ticket of raw.tickets) {
    validateTicket(ticket);
    need(!slots.has(ticket.slot) && !ids.has(ticket.ticket_id), 'POPX_DUPLICATE_TICKET');
    slots.add(ticket.slot); ids.add(ticket.ticket_id);
  }
  return freeze(copy(raw));
}

/** A late reply may settle its own journal, but cannot roll back a newer view. */
export function mergeSnapshot(current, candidate) {
  if (!current) return candidate;
  need(candidate.account_scope === current.account_scope && candidate.sessionId === current.sessionId, 'POPX_SESSION_CHANGED');
  if (candidate.revision < current.revision) return current;
  if (candidate.revision === current.revision) {
    need(same({ ...current, server_now: 0 }, { ...candidate, server_now: 0 }), 'POPX_SNAPSHOT_REVISION_CONFLICT');
    return candidate.server_now > current.server_now ? candidate : current;
  }
  need(candidate.wallet.revision >= current.wallet.revision, 'POPX_WALLET_REGRESSION');
  need(candidate.wallet.revision !== current.wallet.revision || candidate.wallet.balance === current.wallet.balance, 'POPX_WALLET_REVISION_CONFLICT');
  if (current.round && candidate.round) {
    const old = current.round, next = candidate.round;
    need(next.sequence >= old.sequence, 'POPX_ROUND_REGRESSION');
    if (next.sequence === old.sequence) {
      need(next.round_id === old.round_id && next.version >= old.version, 'POPX_ROUND_IDENTITY_CHANGED');
      if (next.version === old.version) need(same(next, old), 'POPX_ROUND_VERSION_CONFLICT');
      const phases = ['betting', 'running', 'settled'];
      need(phases.indexOf(next.phase) >= phases.indexOf(old.phase), 'POPX_ROUND_PHASE_REGRESSION');
    } else need(next.round_id !== old.round_id, 'POPX_ROUND_ID_REUSED');
  } else need(!current.round || candidate.round !== null, 'POPX_ROUND_DISAPPEARED');
  for (const old of current.tickets) {
    const next = candidate.tickets.find(ticket => ticket.ticket_id === old.ticket_id);
    if (!next) continue; // Another authorized view can replace a completed slot between reads.
    for (const field of ['accepted_request_id', 'round_id', 'round_sequence', 'slot', 'stake', 'auto_cashout_bps']) need(next[field] === old[field], 'POPX_TICKET_IMMUTABLE_FIELD');
    need(next.version >= old.version, 'POPX_TICKET_VERSION_REGRESSION');
    if (next.version === old.version) need(same(next, old), 'POPX_TICKET_VERSION_CONFLICT');
    need(!TERMINAL.has(old.status) || same(next, old), 'POPX_TICKET_SETTLEMENT_CHANGED');
    need(old.status !== 'active' || next.status !== 'queued', 'POPX_TICKET_STATUS_REGRESSION');
  }
  return candidate;
}
export function validateDraft(draft, limits) {
  need(object(draft), 'POPX_DRAFT_REQUIRED');
  const value = minor(draft.stake), min = minor(limits.min_stake);
  need(value >= min && value <= minor(limits.max_stake) && (value - min) % minor(limits.step_stake) === 0n, 'POPX_STAKE_OUT_OF_RANGE');
  need(draft.auto_cashout_bps === null || integer(draft.auto_cashout_bps, limits.min_auto_cashout_bps) && draft.auto_cashout_bps <= limits.max_auto_cashout_bps, 'POPX_AUTO_CASHOUT_OUT_OF_RANGE');
  return freeze({ stake: draft.stake, auto_cashout_bps: draft.auto_cashout_bps });
}
export function validateCommand(raw, model, accountScope) {
  identity(raw, model);
  need(raw.account_scope === accountScope && HASH.test(raw.account_scope ?? '') && UUID.test(raw.request_id ?? '') && UUID.test(raw.round_id ?? '') && integer(raw.round_sequence), 'POPX_COMMAND_IDENTITY');
  slotNumber(raw.slot);
  const common = ['protocol', 'game_id', 'model_version', 'model_sha256', 'account_scope', 'request_id', 'round_id', 'round_sequence', 'slot', 'action'];
  let fields;
  if (raw.action === 'place') {
    fields = ['expected_round_version', 'stake', 'auto_cashout_bps'];
    need(integer(raw.expected_round_version) && minor(raw.stake) > 0n && (raw.auto_cashout_bps === null || integer(raw.auto_cashout_bps, 10000)), 'POPX_PLACE_COMMAND');
  } else {
    need(['cancel', 'cashout'].includes(raw.action), 'POPX_COMMAND_ACTION');
    fields = ['ticket_id', 'expected_ticket_version'];
    need(UUID.test(raw.ticket_id ?? '') && integer(raw.expected_ticket_version), 'POPX_TICKET_COMMAND');
  }
  need(same(Object.keys(raw).sort(), [...common, ...fields].sort()), 'POPX_COMMAND_AUTHORITY_FIELDS');
  return freeze(copy(raw));
}
export async function commandDigest(command) {
  need(typeof globalThis.crypto?.subtle?.digest === 'function', 'POPX_DIGEST_UNAVAILABLE');
  const bytes = new TextEncoder().encode(canonical(command));
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), byte => byte.toString(16).padStart(2, '0')).join('');
}
export function validateAck(raw, job, model, sessionId) {
  identity(raw, model);
  const command = job.command;
  need(raw.account_scope === command.account_scope && raw.sessionId === sessionId && raw.request_id === command.request_id && raw.request_digest === job.request_digest && raw.currency === 'ETB' && typeof raw.replayed === 'boolean', 'POPX_ACK_IDENTITY');
  const snapshot = validateSnapshot(raw.snapshot, model);
  need(snapshot.account_scope === raw.account_scope && snapshot.sessionId === raw.sessionId, 'POPX_ACK_SESSION');
  need(['accepted', 'rejected', 'pending'].includes(raw.disposition), 'POPX_ACK_DISPOSITION');
  if (raw.disposition !== 'accepted') {
    need(raw.ticket === null && raw.wallet_receipt === null, 'POPX_UNACCEPTED_RECEIPT');
    if (raw.disposition === 'rejected') need(raw.terminal === true && /^[A-Z][A-Z0-9_]{0,95}$/.test(raw.error?.code ?? ''), 'POPX_REJECTION_PROOF');
    else need(raw.terminal === false && raw.error === null, 'POPX_PENDING_PROOF');
    return freeze({ ...copy(raw), snapshot });
  }
  need(raw.terminal === true && raw.error === null, 'POPX_ACCEPTANCE_PROOF');
  const ticket = validateTicket(raw.ticket), receipt = raw.wallet_receipt;
  need(ticket.slot === command.slot && ticket.round_id === command.round_id && ticket.round_sequence === command.round_sequence, 'POPX_ACK_TICKET_IDENTITY');
  need(object(receipt) && UUID.test(receipt.entry_id ?? '') && receipt.currency === 'ETB' && receipt.request_id === command.request_id && receipt.ticket_id === ticket.ticket_id && receipt.round_id === ticket.round_id && integer(receipt.revision), 'POPX_RECEIPT_IDENTITY');
  const before = minor(receipt.balance_before), after = minor(receipt.balance_after), debit = minor(receipt.debit), credit = minor(receipt.credit);
  need(before - debit + credit === after, 'POPX_RECEIPT_BALANCE');
  if (command.action === 'place') {
    need(ticket.accepted_request_id === command.request_id && ticket.stake === command.stake && ticket.auto_cashout_bps === command.auto_cashout_bps && ['queued', 'active'].includes(ticket.status), 'POPX_PLACE_RECEIPT');
    need(debit === minor(command.stake) && credit === 0n, 'POPX_PLACE_DEBIT');
  } else {
    need(ticket.ticket_id === command.ticket_id && ticket.version > command.expected_ticket_version, 'POPX_ACTION_RECEIPT');
    need(ticket.status === (command.action === 'cancel' ? 'cancelled' : 'cashed_out') && debit === 0n && credit === minor(ticket.payout), 'POPX_ACTION_CREDIT');
  }
  need(snapshot.wallet.revision >= receipt.revision, 'POPX_RECEIPT_SNAPSHOT_ORDER');
  if (snapshot.wallet.revision === receipt.revision) need(snapshot.wallet.balance === receipt.balance_after, 'POPX_RECEIPT_SNAPSHOT_BALANCE');
  return freeze({ ...copy(raw), snapshot });
}
