import test from 'node:test';
import assert from 'node:assert/strict';
import { createPopXClient, journalKey } from './shared-round-client.mjs';
import { createPopXTransport } from './shared-round-transport.mjs';
import { createPopXAutoplay } from './popx-autoplay.mjs';
import { PROTOCOL, GAME_ID, JOURNAL_SCHEMA, copy, commandDigest, validateSnapshot, mergeSnapshot, validateCommand, minor } from './shared-round-contract.mjs';

// These are deterministic .invalid fixtures, not an outcome model or a live wallet.
const model = { model_version: 'fixture-only-popx-shared-v1', model_sha256: 'a'.repeat(64) };
const scope = 'b'.repeat(64), session = 'c'.repeat(64);
const id = n => '10000000-0000-4000-8000-' + String(n).padStart(12, '0');
const money = value => `${value / 100n}.${String(value % 100n).padStart(2, '0')}`;
const deferred = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };
const tick = () => new Promise(resolve => setImmediate(resolve));
function state(change = {}) {
  return { protocol: PROTOCOL, game_id: GAME_ID, ...model, authenticated: true, currency: 'ETB', account_scope: scope, sessionId: session,
    revision: 1, server_now: 1000, release_ready: true,
    capabilities: { shared_rounds: true, ticket_slots: 2, server_auto_cashout: true, idempotent_recovery: true },
    wallet: { revision: 1, balance: '100.00' },
    round: { round_id: id(100), sequence: 7, version: 0, phase: 'betting', board: null, multiplier_bps: 10000, next_event_at: 10000 },
    bet_window: { round_id: id(100), sequence: 7, version: 0, kind: 'current', closes_at: 10000 },
    limits: { min_stake: '1.00', max_stake: '20.00', step_stake: '0.50', min_auto_cashout_bps: 11000, max_auto_cashout_bps: 1000000 },
    tickets: [], ...change };
}
function memory() {
  const values = new Map();
  return { values, getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, String(value)), removeItem: key => values.delete(key) };
}
function makeTicket(command, number = 200 + command.slot) {
  return { ticket_id: id(number), accepted_request_id: command.request_id, round_id: command.round_id, round_sequence: command.round_sequence,
    slot: command.slot, version: 0, status: 'queued', stake: command.stake, auto_cashout_bps: command.auto_cashout_bps,
    cashout_amount: null, payout: null, allowed_actions: ['cancel'] };
}
async function ack(command, snapshot, change = {}) {
  return { protocol: PROTOCOL, game_id: GAME_ID, ...model, account_scope: command.account_scope, sessionId: snapshot.sessionId, currency: 'ETB',
    request_id: command.request_id, request_digest: await commandDigest(command), disposition: 'rejected', terminal: true, replayed: false,
    snapshot: copy(snapshot), ticket: null, wallet_receipt: null, error: { code: 'BET_WINDOW_CLOSED' }, ...change };
}
async function accept(command, before, options = {}) {
  const original = before.tickets.find(ticket => ticket.ticket_id === command.ticket_id);
  const ticket = command.action === 'place' ? makeTicket(command, options.ticketNumber) : { ...copy(original), version: original.version + 1,
    status: command.action === 'cancel' ? 'cancelled' : 'cashed_out', payout: command.action === 'cancel' ? original.stake : original.cashout_amount, cashout_amount: null, allowed_actions: [] };
  const debit = command.action === 'place' ? command.stake : '0.00', credit = command.action === 'place' ? '0.00' : ticket.payout;
  const balance = money(minor(before.wallet.balance) - minor(debit) + minor(credit));
  const snapshot = { ...copy(before), revision: before.revision + 1, wallet: { revision: before.wallet.revision + 1, balance }, tickets: [...before.tickets.filter(item => item.slot !== command.slot), ticket] };
  const receipt = { entry_id: id(500 + snapshot.revision), request_id: command.request_id, ticket_id: ticket.ticket_id, round_id: ticket.round_id, currency: 'ETB',
    revision: snapshot.wallet.revision, balance_before: before.wallet.balance, balance_after: balance, debit, credit };
  return ack(command, snapshot, { disposition: 'accepted', ticket, wallet_receipt: receipt, error: null, ...options });
}
function harness(options = {}) {
  let sequence = 1, time = 0;
  const storage = options.storage ?? memory(), calls = [], balances = [];
  const fixture = { current: state(), calls, balances, storage, time: value => { time = value; } };
  const transport = {
    state: async request => options.read ? options.read(request, fixture) : copy(fixture.current),
    send: async (command, request) => {
      calls.push({ command: copy(command), ...request });
      if (options.send) return options.send(command, request, fixture);
      const response = await accept(command, fixture.current); fixture.current = copy(response.snapshot); return response;
    },
  };
  fixture.client = createPopXClient({ model, transport, storage, keyFactory: () => id(sequence++), now: () => time, onChange: options.onChange, onBalance: value => balances.push(copy(value)) });
  return fixture;
}

test('opening PopX and setting two auto-cashout drafts never starts a ticket or a timer wager', async () => {
  const h = harness(); await h.client.connect();
  h.client.setDraft(1, { stake: '2.00', auto_cashout_bps: 14000 });
  h.client.setDraft(2, { stake: '3.50', auto_cashout_bps: 25000 });
  h.time(20000); await tick();
  assert.equal(h.calls.length, 0);
  assert.deepEqual(h.client.snapshot().panels.map(panel => panel.draft), [{ stake: '2.00', auto_cashout_bps: 14000 }, { stake: '3.50', auto_cashout_bps: 25000 }]);
  assert.equal(h.client.snapshot().panels[0].controls.bet, false, 'old betting deadline disables, never authorizes');
  assert.equal(h.client.snapshot().snapshot.wallet.balance, '100.00');
});

test('both slots use server ticket IDs, independent auto-cashout, and persisted requests before POST', async () => {
  const h = harness({ send: async (command, request, fixture) => {
    const pending = JSON.parse(fixture.storage.getItem(journalKey(scope, command.slot)));
    assert.deepEqual(pending.command, command); assert.equal(pending.request_digest, await commandDigest(command));
    assert.equal('ticket_id' in command, false); assert.equal('payout' in command, false);
    assert.equal(request.replayOnly, false);
    const response = await accept(command, fixture.current); fixture.current = response.snapshot; return response;
  } });
  await h.client.connect(); h.client.setDraft(1, { auto_cashout_bps: 12500 }); h.client.setDraft(2, { stake: '2.50', auto_cashout_bps: 30000 });
  await h.client.place(1); await h.client.place(2);
  const view = h.client.snapshot();
  assert.deepEqual(view.panels.map(panel => panel.ticket.ticket_id), [id(201), id(202)]);
  assert.deepEqual(view.panels.map(panel => panel.ticket.auto_cashout_bps), [12500, 30000]);
  assert.equal(view.snapshot.wallet.balance, '96.50'); assert.equal(h.storage.values.size, 0);
  assert.deepEqual(view.panels.map(panel => panel.controls.cancel), [true, true]);
});

test('one delayed panel does not block the other; older accepted reply cannot clobber either ticket or balance', async () => {
  const first = deferred(), dispatched = deferred();
  let firstAck;
  const h = harness({ send: async (command, _request, fixture) => {
    const result = await accept(command, fixture.current); fixture.current = copy(result.snapshot);
    if (command.slot === 1) { firstAck = result; dispatched.resolve(); return first.promise; }
    return result;
  } });
  await h.client.connect(); const pending = h.client.place(1); await dispatched.promise;
  await assert.rejects(h.client.place(1), { code: 'POPX_PANEL_BUSY' });
  await h.client.place(2); assert.equal(h.client.snapshot().snapshot.wallet.balance, '98.00');
  first.resolve(firstAck); await pending;
  assert.equal(h.calls.length, 2); assert.equal(h.client.snapshot().snapshot.wallet.balance, '98.00');
  assert.equal(h.client.snapshot().snapshot.tickets.length, 2); assert.equal(h.storage.values.size, 0);
  assert.deepEqual(h.balances.map(item => item.balance), ['100.00', '99.00', '98.00']);
});

test('a fresh external wallet revision survives a delayed accepted ticket reply', async () => {
  const hold = deferred(), started = deferred(); let original;
  const h = harness({ send: async (command, _request, fixture) => { original = await accept(command, fixture.current); fixture.current = copy(original.snapshot); started.resolve(); return hold.promise; } });
  await h.client.connect(); const promise = h.client.place(1); await started.promise;
  h.current = { ...h.current, revision: 20, wallet: { revision: 30, balance: '250.00' } };
  await h.client.refresh(); hold.resolve(original); await promise;
  assert.equal(h.client.snapshot().snapshot.wallet.balance, '250.00');
  assert.equal(h.balances.at(-1).revision, 30); assert.equal(h.storage.values.size, 0);
});

test('correlated terminal rejection resets only its panel and does not change the wallet', async () => {
  const h = harness({ send: (command, _request, fixture) => ack(command, fixture.current) }); await h.client.connect();
  const rejected = await h.client.place(1);
  assert.equal(rejected.disposition, 'rejected'); assert.equal(h.client.snapshot().panels[0].status, 'rejected');
  assert.equal(h.client.snapshot().panels[0].controls.bet, true); assert.equal(h.storage.values.size, 0);
  assert.equal(h.client.snapshot().snapshot.wallet.balance, '100.00');
  await h.client.place(1); assert.notEqual(h.calls[0].command.request_id, h.calls[1].command.request_id);
});

test('ambiguous failure preserves the exact command through new-session recovery and changed controls', async () => {
  let accepted;
  const h = harness({ send: async (command, request, fixture) => {
    if (!request.replayOnly) { accepted = await accept(command, fixture.current); fixture.current = copy(accepted.snapshot); throw Object.assign(new Error('timeout'), { code: 'POPX_REQUEST_TIMEOUT' }); }
    return { ...copy(accepted), replayed: true, sessionId: fixture.current.sessionId, snapshot: copy(fixture.current) };
  } });
  await h.client.connect(); h.client.setDraft(1, { stake: '2.00', auto_cashout_bps: 14000 });
  await assert.rejects(h.client.place(1), { code: 'POPX_REQUEST_TIMEOUT' });
  const original = copy(h.calls[0].command); assert.equal(h.client.snapshot().panels[0].status, 'recovering');
  await assert.rejects(h.client.place(1), { code: 'POPX_RECOVERY_REQUIRED' });
  h.current = { ...h.current, sessionId: 'd'.repeat(64) }; h.client.disconnect(); await h.client.connect();
  h.client.setDraft(1, { stake: '10.00', auto_cashout_bps: 50000 });
  const result = await h.client.recover(1);
  assert.equal(result.replayed, true); assert.deepEqual(h.calls[1].command, original);
  assert.equal(h.calls[1].sessionId, 'd'.repeat(64)); assert.equal(h.calls[1].replayOnly, true);
  assert.equal(h.client.snapshot().snapshot.wallet.balance, '98.00'); assert.equal(h.storage.values.size, 0);
});

test('server pending and generic HTTP errors do not authorize a new request or erase recovery', async () => {
  let attempts = 0;
  const h = harness({ send: async (command, _request, fixture) => {
    attempts++;
    if (attempts === 1) return ack(command, fixture.current, { disposition: 'pending', terminal: false, error: null });
    if (attempts === 2) throw Object.assign(new Error('unavailable'), { code: 'GAME_RELEASE_NOT_READY', status: 503 });
    return ack(command, fixture.current);
  } });
  await h.client.connect(); const first = await h.client.place(1); assert.equal(first.disposition, 'pending');
  assert.equal(h.storage.values.size, 1); await assert.rejects(h.client.recover(1), { code: 'GAME_RELEASE_NOT_READY' });
  assert.equal(h.storage.values.size, 1); await h.client.connect();
  await h.client.recover(1); assert.equal(h.storage.values.size, 0);
  assert.equal(new Set(h.calls.map(call => call.command.request_id)).size, 1);
});

test('receipt identity, money and fingerprint mismatches fail closed with a recoverable request', async t => {
  const changes = {
    owner: value => { value.account_scope = 'e'.repeat(64); },
    request: value => { value.request_id = id(999); },
    fingerprint: value => { value.request_digest = 'f'.repeat(64); },
    ticket: value => { value.ticket.round_id = id(999); },
    debit: value => { value.wallet_receipt.debit = '0.50'; },
    wallet: value => { value.snapshot.wallet.balance = '0.00'; },
    unprovenRejection: value => { value.disposition = 'rejected'; value.terminal = false; value.ticket = null; value.wallet_receipt = null; value.error = { code: 'REFUSED' }; },
  };
  for (const [name, change] of Object.entries(changes)) await t.test(name, async () => {
    const h = harness({ send: async (command, _request, fixture) => { const value = await accept(command, fixture.current); change(value); return value; } });
    await h.client.connect(); await assert.rejects(h.client.place(1));
    assert.equal(h.storage.values.size, 1); assert.equal(h.client.snapshot().panels[0].status, 'recovering');
    assert.equal(h.client.snapshot().snapshot.wallet.balance, '100.00');
  });
});

test('malformed durable request or changed model cannot be replayed', async () => {
  const h = harness(); h.storage.setItem(journalKey(scope, 1), '{broken');
  await assert.rejects(h.client.connect(), { code: 'POPX_JOURNAL_JSON' }); assert.equal(h.calls.length, 0);
  const h2 = harness(); h2.current.model_sha256 = 'e'.repeat(64);
  await assert.rejects(h2.client.connect(), { code: 'POPX_MODEL_MISMATCH' }); assert.equal(h2.calls.length, 0);
});

test('a storage write failure prevents POST', async () => {
  const storage = memory(); storage.setItem = () => { throw Error('storage denied'); };
  const h = harness({ storage }); await h.client.connect();
  await assert.rejects(h.client.place(1), error => error.code === 'POPX_STORAGE_UNAVAILABLE' && error.noWagerDispatched === true);
  assert.equal(h.calls.length, 0); assert.equal(h.client.snapshot().snapshot.wallet.balance, '100.00');
  assert.equal(h.client.snapshot().panels[0].pending, null);
  assert.equal(h.client.snapshot().panels[0].controls.bet, true);
});

test('session expiry stops the sending state while preserving an uncertain original request', async () => {
  const h = harness({ send: async () => { throw Object.assign(new Error('expired'), { code: 'AUTH_REQUIRED', status: 401 }); } });
  await h.client.connect(); await assert.rejects(h.client.place(1), { status: 401 });
  assert.equal(h.client.snapshot().connected, false); assert.equal(h.client.snapshot().panels[0].status, 'recovering');
  assert.equal(h.storage.values.size, 1); assert.equal(h.calls.length, 1);
});

test('another view replacing the journal is never erased by a late response', async () => {
  const hold = deferred(), started = deferred(); let response;
  const h = harness({ send: async (command, _request, fixture) => { response = await accept(command, fixture.current); started.resolve(); return hold.promise; } });
  await h.client.connect(); const promise = h.client.place(1); await started.promise;
  h.storage.setItem(journalKey(scope, 1), '{"foreign":"request"}'); hold.resolve(response);
  await assert.rejects(promise, { code: 'POPX_JOURNAL_CHANGED' });
  assert.equal(h.storage.getItem(journalKey(scope, 1)), '{"foreign":"request"}');
  assert.equal(h.client.snapshot().snapshot.wallet.balance, '100.00');
});

test('a response for a previous signed-in account cannot update a new account or consume its journal', async () => {
  const hold = deferred(), started = deferred(); let original;
  const h = harness({ send: async (command, _request, fixture) => { original = await accept(command, fixture.current); started.resolve(); return hold.promise; } });
  await h.client.connect(); const old = h.client.place(1); await started.promise;
  h.current = state({ account_scope: 'e'.repeat(64), sessionId: 'f'.repeat(64), wallet: { revision: 1, balance: '500.00' } });
  await h.client.connect(); hold.resolve(original); await assert.rejects(old, { code: 'POPX_STALE_SESSION' });
  assert.equal(h.client.snapshot().snapshot.wallet.balance, '500.00'); assert.equal(h.client.snapshot().panels[0].pending, null);
  assert.ok(h.storage.getItem(journalKey(scope, 1))); assert.equal(h.storage.getItem(journalKey('e'.repeat(64), 1)), null);
});

test('queued cancel refunds the server receipt once and leaves the second ticket intact', async () => {
  const h = harness(); await h.client.connect(); await h.client.place(1); await h.client.place(2); await h.client.cancel(1);
  const view = h.client.snapshot(); assert.equal(view.snapshot.wallet.balance, '99.00');
  assert.equal(view.panels[0].ticket.status, 'cancelled'); assert.equal(view.panels[1].ticket.status, 'queued');
  assert.equal(h.calls.at(-1).command.ticket_id, id(201)); assert.equal(h.calls.at(-1).command.action, 'cancel');
  assert.equal('credit' in h.calls.at(-1).command, false);
  assert.equal(view.panels[0].controls.bet, false, 'an accepted/cancelled ticket still owns this round slot');
  await assert.rejects(h.client.place(1), { code: 'POPX_ACTION_UNAVAILABLE' });
  await assert.rejects(h.client.cancel(1), { code: 'POPX_ACTION_UNAVAILABLE' }); assert.equal(h.calls.length, 3);
});

test('cashout names its active ticket; local multiplier/time changes send no automatic cashout', async () => {
  const h = harness(); await h.client.connect(); h.client.setDraft(1, { auto_cashout_bps: 14000 }); await h.client.place(1);
  h.current = { ...h.current, revision: 3, bet_window: null,
    round: { ...h.current.round, version: 1, phase: 'running', board: Array.from({ length: 5 }, () => Array(6).fill('candy_1')), multiplier_bps: 12500 },
    tickets: h.current.tickets.map(ticket => ({ ...ticket, version: 1, status: 'active', cashout_amount: '1.25', allowed_actions: ['cashout'] })) };
  await h.client.refresh(); h.time(200000); await tick(); assert.equal(h.calls.length, 1);
  const result = await h.client.cashout(1); assert.equal(result.ticket.payout, '1.25');
  assert.equal(h.client.snapshot().snapshot.wallet.balance, '100.25');
  assert.equal(h.calls[1].command.ticket_id, id(201)); assert.equal(h.calls[1].command.expected_ticket_version, 1);
  assert.equal('payout' in h.calls[1].command, false); assert.equal('multiplier' in h.calls[1].command, false);
});

test('new requests use only the fresh server betting window, not a predicted next-round UUID', async () => {
  const h = harness(); await h.client.connect();
  h.current = { ...h.current, revision: 2, round: { ...h.current.round, phase: 'running', version: 1 },
    bet_window: { round_id: id(101), sequence: 8, version: 0, kind: 'next', closes_at: 8000 } };
  await h.client.place(1);
  assert.equal(h.calls[0].command.round_id, id(101)); assert.equal(h.calls[0].command.round_sequence, 8);
});

test('server minimum, step and release gate prevent incompatible bets without POST', async () => {
  const h = harness(); await h.client.connect();
  assert.throws(() => h.client.setDraft(1, { stake: '0.10' }), { code: 'POPX_STAKE_OUT_OF_RANGE' });
  assert.throws(() => h.client.setDraft(1, { stake: '1.25' }), { code: 'POPX_STAKE_OUT_OF_RANGE' });
  h.current = { ...h.current, revision: 2, release_ready: false };
  await assert.rejects(h.client.place(1), { code: 'GAME_RELEASE_NOT_READY' }); assert.equal(h.calls.length, 0);
  const incompatible = harness(); incompatible.current.capabilities.shared_rounds = false;
  await assert.rejects(incompatible.client.connect(), { code: 'POPX_SHARED_ROUND_CAPABILITY_REQUIRED' });
});

test('revision conflicts reject rollback, changed balances, and immutable accepted ticket mutation', async () => {
  const before = validateSnapshot(state(), model);
  assert.throws(() => mergeSnapshot(before, validateSnapshot(state({ wallet: { revision: 1, balance: '101.00' } }), model)), { code: 'POPX_SNAPSHOT_REVISION_CONFLICT' });
  assert.throws(() => mergeSnapshot(before, validateSnapshot(state({ revision: 2, wallet: { revision: 0, balance: '100.00' } }), model)), { code: 'POPX_WALLET_REGRESSION' });
  const h = harness(); await h.client.connect(); await h.client.place(1);
  h.current = { ...h.current, revision: 3, tickets: h.current.tickets.map(ticket => ({ ...ticket, version: 1, auto_cashout_bps: 20000 })) };
  await assert.rejects(h.client.refresh(), { code: 'POPX_TICKET_IMMUTABLE_FIELD' });
  assert.equal(h.client.snapshot().panels[0].ticket.auto_cashout_bps, null);
});

test('the command contract rejects a client-invented payout/ticket identity', async () => {
  const h = harness(); await h.client.connect(); await h.client.place(1); const command = h.calls[0].command;
  assert.throws(() => validateCommand({ ...command, payout: '100.00' }, model, scope), { code: 'POPX_COMMAND_AUTHORITY_FIELDS' });
  assert.throws(() => validateCommand({ ...command, ticket_id: id(999) }, model, scope), { code: 'POPX_COMMAND_AUTHORITY_FIELDS' });
});

test('HTTP adapter uses explicit same-origin paths, existing session guard, and replay-only body', async () => {
  const calls = [];
  const transport = createPopXTransport({ origin: 'https://popx-fixture.invalid', statePath: '/fixture/state', actionPath: '/fixture/action', fetcher: async (url, options) => {
    calls.push({ url, ...options }); return new Response(JSON.stringify({ ok: true }), { headers: { 'content-type': 'application/json' } });
  } });
  await transport.state(); await transport.send({ request_id: id(1) }, { sessionId: session, replayOnly: true });
  assert.equal(calls[0].method, 'GET'); assert.equal(calls[1].method, 'POST');
  assert.equal(calls[1].credentials, 'same-origin'); assert.equal(calls[1].cache, 'no-store'); assert.equal(calls[1].redirect, 'error');
  assert.equal(calls[1].headers['X-Zplay-Library-Session'], session);
  assert.deepEqual(JSON.parse(calls[1].body), { request_id: id(1), replayOnly: true });
  assert.throws(() => createPopXTransport({ origin: 'https://popx-fixture.invalid', statePath: '//other.invalid/state', actionPath: '/action' }), { code: 'POPX_TRANSPORT_PATH' });
  assert.throws(() => createPopXTransport({ origin: 'https://popx-fixture.invalid' }), { code: 'POPX_TRANSPORT_PATH' });
});

test('HTTP adapter bounds time even when a fetcher ignores abort; failed POST remains ambiguous', async () => {
  const transport = createPopXTransport({ origin: 'https://popx-fixture.invalid', statePath: '/state', actionPath: '/action', timeoutMs: 5, fetcher: () => new Promise(() => {}) });
  await assert.rejects(transport.send({ request_id: id(1) }, { sessionId: session }), error => error.code === 'POPX_REQUEST_TIMEOUT' && error.requestMayHaveCommitted === true);
});

test('HTTP adapter rejects oversized/non-JSON replies and preserves the release guard', async () => {
  const create = response => createPopXTransport({ origin: 'https://popx-fixture.invalid', statePath: '/state', actionPath: '/action', maximumBytes: 1024, fetcher: async () => response });
  await assert.rejects(create(new Response(JSON.stringify({ data: 'x'.repeat(1024) }), { headers: { 'content-type': 'application/json' } })).state(), { code: 'POPX_RESPONSE_SIZE' });
  await assert.rejects(create(new Response('<html>sign in</html>')).state(), { code: 'POPX_RESPONSE_TYPE' });
  await assert.rejects(create(new Response(JSON.stringify({ error: 'GAME_RELEASE_NOT_READY' }), { status: 503, headers: { 'content-type': 'application/json' } })).state(), { code: 'GAME_RELEASE_NOT_READY', status: 503 });
});

test('native infinity default and configured per-ticket autoplay stay inert before START and never repeat a bet window', async () => {
  let autoplay;
  const h = harness({ onChange: view => autoplay?.observe(view) }); await h.client.connect();
  autoplay = createPopXAutoplay({ client: h.client });
  assert.equal(autoplay.snapshot(1).settings.rounds, null); assert.equal(autoplay.snapshot(2).settings.rounds, null);
  assert.equal(autoplay.snapshot(1).running, false); assert.equal(autoplay.snapshot(2).running, false);
  autoplay.observe(h.client.snapshot()); await tick(); assert.equal(h.calls.length, 0, 'opening with infinity selected is inert');
  autoplay.configure(1, { rounds: 10, balance_decrease: '10.00' }); autoplay.observe(h.client.snapshot()); await tick();
  assert.equal(h.calls.length, 0);
  autoplay.start(1); for (let i = 0; i < 8 && autoplay.snapshot(1).pending; i++) await tick();
  assert.equal(h.calls.length, 1); assert.equal(autoplay.snapshot(1).remaining, 9);
  autoplay.observe(h.client.snapshot()); await tick(); assert.equal(h.calls.length, 1);
  assert.equal(autoplay.snapshot(2).running, false); autoplay.stop(1); assert.equal(autoplay.snapshot(1).running, false);
});

test('STOP during autoplay fresh-state read prevents its POST and durable journal', async () => {
  const held = deferred(); let hold = false, autoplay;
  const h = harness({ read: (_request, fixture) => hold ? held.promise : copy(fixture.current), onChange: view => autoplay?.observe(view) });
  await h.client.connect(); autoplay = createPopXAutoplay({ client: h.client }); hold = true;
  autoplay.start(1); autoplay.stop(1); held.resolve(copy(h.current));
  for (let i = 0; i < 8 && autoplay.snapshot(1).pending; i++) await tick();
  assert.equal(h.calls.length, 0); assert.equal(h.storage.values.size, 0);
  assert.equal(h.client.snapshot().panels[0].controls.bet, true);
});

test('hidden autoplay stops future placements; an already dispatched ambiguous request stays recoverable', async () => {
  let active = true, autoplay; const hold = deferred(), started = deferred();
  const h = harness({ send: () => { started.resolve(); return hold.promise; }, onChange: view => autoplay?.observe(view) });
  await h.client.connect(); autoplay = createPopXAutoplay({ client: h.client, isActive: () => active });
  autoplay.start(2); await started.promise; active = false; autoplay.pause();
  hold.reject(Object.assign(new Error('timeout'), { code: 'POPX_REQUEST_TIMEOUT' }));
  for (let i = 0; i < 8 && autoplay.snapshot(2).pending; i++) await tick();
  active = true; autoplay.observe(h.client.snapshot()); await tick();
  assert.equal(h.calls.length, 1); assert.equal(autoplay.snapshot(2).running, false);
  assert.equal(h.client.snapshot().panels[1].status, 'recovering'); assert.equal(h.storage.values.size, 1);
});

test('autoplay balance stop uses authoritative wallet values and preserves the accepted ticket', async () => {
  let autoplay;
  const h = harness({ onChange: view => autoplay?.observe(view) }); await h.client.connect(); autoplay = createPopXAutoplay({ client: h.client });
  autoplay.configure(1, { rounds: null, balance_decrease: '1.00' }); autoplay.start(1);
  for (let i = 0; i < 8 && autoplay.snapshot(1).pending; i++) await tick();
  assert.equal(autoplay.snapshot(1).running, false); assert.equal(autoplay.snapshot(1).reason, 'BALANCE_DECREASE');
  assert.equal(h.client.snapshot().panels[0].ticket.status, 'queued'); assert.equal(h.client.snapshot().snapshot.wallet.balance, '99.00'); assert.equal(h.calls.length, 1);
});
