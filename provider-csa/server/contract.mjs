import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

export const MAX_BODY_BYTES = 64 * 1024;
export const CALLBACK_PATH = '/api/csa/wallet';
export const PROFILE_PATH = '/api/csa/session';
export class CsaWalletError extends Error {
  constructor(code, status = 400) { super(code); this.code = code; this.status = status; }
}
export const fail = (code, status) => { throw new CsaWalletError(code, status); };
const string = (value, max = 256) => typeof value === 'string' && value.length > 0 && value.length <= max && !/[\u0000-\u001f\u007f]/.test(value);
export function accountIdentity(value) {
  if (!string(value, 128)) fail('CSA_ACCOUNT_REQUIRED');
  return value;
}
export function validateMessage(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || !['balance', 'debit', 'credit'].includes(value.type)) fail('INVALID_CALLBACK');
  if (typeof value.player_id !== 'string' || !/^[A-Za-z0-9_.@-]{1,64}$/.test(value.player_id) || value.currency !== 'ETB') fail('INVALID_PLAYER_OR_CURRENCY');
  const message = { type: value.type, player_id: value.player_id, currency: 'ETB' };
  if (value.type === 'balance') return Object.freeze(message);
  if (!string(value.transaction_id) || !Number.isSafeInteger(value.amount) || value.amount < 0 ||
      (value.rollback !== undefined && typeof value.rollback !== 'boolean')) fail('INVALID_MOVEMENT');
  Object.assign(message, { transaction_id: value.transaction_id, amount: value.amount, rollback: value.rollback ?? false });
  for (const key of ['reason', 'round_id', 'game_id']) {
    if (value[key] !== undefined && value[key] !== null &&
        !(key === 'reason' && value[key] === '') && !string(value[key], key === 'reason' ? 1024 : 256)) fail('INVALID_MOVEMENT_METADATA');
    message[key] = value[key] ?? null;
  }
  return Object.freeze(message);
}
// Apply to a validated ETB movement only after the immutable receipt lookup.
// A zero debit is a CSA free spin. A reversal can unwind a sub-birr win.
export const MIN_PAID_BET_MINOR = 100;
export function enforceNewEtbStake(message, reject = fail) {
  if (message.type === 'debit' && message.rollback !== true &&
      message.amount > 0 && message.amount < MIN_PAID_BET_MINOR) {
    reject('MINIMUM_BET_ETB', 400);
  }
}
export function fingerprint(message) {
  const m = validateMessage(message);
  // A provider retry may have a new timestamp/signature; movement identity is
  // semantic, not raw JSON key order or retry time. Unknown reasons are valid.
  return createHash('sha256').update(JSON.stringify(m)).digest('hex');
}
export function providerPlayerId(accountId, userId) {
  accountIdentity(accountId);
  if (!string(userId, 256)) fail('INVALID_CANONICAL_USER');
  return 'zplay_' + createHash('sha256').update(accountId + '\0' + userId).digest('hex').slice(0, 48);
}
export function transferId(accountId, transactionId) {
  return 'csa:' + createHash('sha256').update(accountIdentity(accountId) + '\0' + transactionId).digest('hex');
}
function constantEqual(left, right) {
  const a = Buffer.from(left), b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}
export function verifySignature(headers, rawBody, { keyId, secret, now = Date.now } = {}) {
  if (typeof keyId !== 'string' || !keyId || typeof secret !== 'string' || !secret) return false;
  const suppliedKey = headers.get('X-CSA-Key-Id') ?? '', timestamp = headers.get('X-CSA-Timestamp') ?? '', signature = headers.get('X-CSA-Signature') ?? '';
  if (!constantEqual(suppliedKey, keyId) || !/^\d{1,12}$/.test(timestamp) || !/^[a-fA-F0-9]{64}$/.test(signature)) return false;
  const seconds = Number(timestamp);
  if (!Number.isSafeInteger(seconds) || Math.abs(now() / 1000 - seconds) > 60) return false;
  const expected = createHmac('sha256', secret).update(timestamp + '.').update(rawBody).digest();
  return timingSafeEqual(expected, Buffer.from(signature, 'hex'));
}
export async function readBody(request, limit = MAX_BODY_BYTES) {
  const length = request.headers.get('content-length');
  if (length !== null && (!/^\d+$/.test(length) || Number(length) > limit)) fail('BODY_TOO_LARGE', 413);
  if (!request.body) return Buffer.alloc(0);
  const reader = request.body.getReader(), chunks = []; let bytes = 0;
  try {
    while (true) {
      const item = await reader.read(); if (item.done) break;
      bytes += item.value.byteLength;
      if (bytes > limit) { await reader.cancel().catch(() => {}); fail('BODY_TOO_LARGE', 413); }
      chunks.push(Buffer.from(item.value));
    }
    return Buffer.concat(chunks, bytes);
  } finally { reader.releaseLock(); }
}
export const response = (value, status = 200) => new Response(JSON.stringify(value), { status,
  headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' } });
export function safeBalance(value) {
  const n = BigInt(value);
  if (n < 0n || n > BigInt(Number.MAX_SAFE_INTEGER)) fail('BALANCE_OUT_OF_RANGE', 503);
  return Number(n);
}
