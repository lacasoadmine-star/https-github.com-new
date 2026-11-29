import test from 'node:test';
import assert from 'node:assert/strict';
import { fixture, fixtureActor, fixtureId } from './fixture.mjs';
import { NATIVE_MULTIPLIER_SYMBOL, serverError } from './authority.mjs';
import { mergeSnapshot } from '../shared-round-contract.mjs';
import { createPopXReconciler } from './service.mjs';

const hasCode = code => error => error.code === code || error.message === code;
const place = async (f, slot = 1, change = {}, actor = f.actor) => f.service.action(actor, f.command(slot, change, actor));
const debitCount = f => [...f.db.data.transfers.values()].filter(row => row.kind === 'casino_bet').length;
const winCount = f => [...f.db.data.transfers.values()].filter(row => row.kind === 'casino_win').length;
function conserved(f, before) { assert.equal(f.db.total(), before); assert.equal(f.db.data.ledger.reduce((n, row) => n + row.delta, 0n), 0n); }
async function running(f) { f.authority.advance('running'); f.setTime(1200); return f.service.state(f.actor); }

test('missing native authority cannot expose ready state or charge a wallet', async () => {
  const f = fixture({ authority: null }), before = f.db.total();
  await assert.rejects(f.service.state(f.actor), hasCode('GAME_RELEASE_NOT_READY'));
  await assert.rejects(f.service.action(f.actor, f.command()), hasCode('GAME_RELEASE_NOT_READY'));
  assert.equal(debitCount(f), 0); assert.equal(f.db.data.requests.size, 0); conserved(f, before);
});

test('legacy eleven-symbol and single-player model capabilities are refused', async () => {
  for (const change of ['symbols', 'implementation', 'auto']) {
    const f = fixture();
    if (change === 'symbols') f.authority.descriptor.symbols.ordinary.push('old10', 'old11');
    if (change === 'implementation') f.authority.descriptor.implementation = 'independent-single-player-cascade-crash-v1';
    if (change === 'auto') f.authority.descriptor.recoverable_auto_cashout = false;
    await assert.rejects(place(f), error => /AUTHORITY_REQUIRED/.test(error.code));
    assert.equal(debitCount(f), 0);
  }
});

test('native multiplier coin requires explicit server values paired with its cells', async () => {
  const f = fixture(); f.authority.view.round.board[0][0] = NATIVE_MULTIPLIER_SYMBOL;
  await assert.rejects(place(f), hasCode('POPX_NATIVE_COIN_VALUES'));
  f.authority.view.round.coin_values = Array.from({ length: 5 }, () => Array(6).fill(null));
  f.authority.view.round.coin_values[0][0] = 500000;
  const view = await f.service.state(f.actor);
  assert.equal(view.round.coin_values[0][0], 500000);
  f.authority.view.round.coin_values[0][1] = 10000;
  await assert.rejects(place(f), hasCode('POPX_NATIVE_COIN_VALUES'));
  assert.equal(debitCount(f), 0);
});

test('unknown board symbols cannot be presented as the native operator model', async () => {
  const f = fixture(); f.authority.view.round.board[0][0] = 'legacy_symbol_11';
  await assert.rejects(place(f), hasCode('POPX_NATIVE_BOARD_SYMBOLS')); assert.equal(debitCount(f), 0);
});

test('two independent slots and another player attach to the same authority-owned round', async () => {
  const f = fixture(), total = f.db.total();
  const [a, b] = await Promise.all([place(f, 1), place(f, 2)]);
  const other = await place(f, 1, {}, fixtureActor('player-b', 'c'.repeat(64)));
  assert.equal(a.disposition, 'accepted'); assert.equal(b.disposition, 'accepted');
  assert.notEqual(a.ticket.ticket_id, b.ticket.ticket_id); assert.equal(a.ticket.round_id, b.ticket.round_id); assert.equal(other.ticket.round_id, a.ticket.round_id);
  assert.equal(f.db.data.wallets.get('player-a'), 9800n); assert.equal(f.db.data.wallets.get('player-b'), 9900n);
  assert.equal(debitCount(f), 3); conserved(f, total);
});

test('concurrent duplicate requests create one ticket and one canonical debit', async () => {
  const f = fixture(), command = f.command();
  const replies = await Promise.all([f.service.action(f.actor, command), f.service.action(f.actor, command)]);
  assert.deepEqual(replies.map(value => value.replayed).sort(), [false, true]);
  assert.equal(replies[0].ticket.ticket_id, replies[1].ticket.ticket_id);
  assert.deepEqual(replies[0].wallet_receipt, replies[1].wallet_receipt);
  assert.equal(debitCount(f), 1); assert.equal(f.db.data.tickets.size, 1);
});

test('different request IDs cannot double-place one round slot', async () => {
  const f = fixture(); const replies = await Promise.all([place(f), place(f)]);
  assert.deepEqual(replies.map(value => value.disposition).sort(), ['accepted', 'rejected']);
  assert.equal(replies.find(value => value.disposition === 'rejected').error.code, 'POPX_SLOT_ALREADY_USED');
  assert.equal(debitCount(f), 1); assert.equal(f.db.data.requests.size, 2);
});

test('client outcomes, extra slots and forged model pins are rejected before any transaction', async () => {
  const f = fixture();
  for (const patch of [{ outcome: { payout: '999.00' } }, { slot: 3 }, { model_sha256: 'f'.repeat(64) }, { userId: 'player-b' }]) {
    await assert.rejects(f.service.action(f.actor, f.command(1, patch)));
  }
  assert.equal(f.db.data.trace.length, 0); assert.equal(debitCount(f), 0);
});

test('server min/max/step policy refuses an invalid stake with a durable correlated rejection', async () => {
  for (const stake of ['0.50', '1.50', '40001.00']) {
    const f = fixture(), command = f.command(1, { stake });
    const reply = await f.service.action(f.actor, command);
    assert.equal(reply.disposition, 'rejected'); assert.equal(reply.error.code, 'POPX_STAKE_OUT_OF_RANGE');
    assert.equal((await f.service.action(f.actor, { ...command, replayOnly: true })).replayed, true); assert.equal(debitCount(f), 0);
  }
});

test('injected minimum 1 ETB and maximum 40000 ETB boundaries settle exact integer minor units', async () => {
  for (const stake of ['1.00', '40000.00']) {
    const f = fixture(); f.db.data.wallets.set('player-a', 5000000n); f.db.data.wallets.set('house', 20000000n); f.authority.liability = '5000000';
    const initial = f.db.total(), reply = await place(f, 1, { stake });
    assert.equal(reply.disposition, 'accepted'); assert.equal(reply.wallet_receipt.debit, stake);
    conserved(f, initial);
  }
});

test('account payout limit includes both ticket liabilities', async () => {
  const f = fixture(); f.db.data.limits.set('player-a', 11000n);
  assert.equal((await place(f, 1)).disposition, 'accepted');
  const second = await place(f, 2); assert.equal(second.disposition, 'rejected'); assert.equal(second.error.code, 'POTENTIAL_PAYOUT_EXCEEDS_ACCOUNT_LIMIT');
  assert.equal(debitCount(f), 1);
});

test('bankroll capacity and insufficient balance fail before any money move', async () => {
  const a = fixture(); a.db.data.wallets.set('house', 0n);
  assert.equal((await place(a)).error.code, 'BANKROLL_CAPACITY_UNAVAILABLE'); assert.equal(a.db.data.transfers.size, 0);
  const b = fixture(); b.db.data.wallets.set('player-a', 99n);
  assert.equal((await place(b)).error.code, 'INSUFFICIENT_FUNDS'); assert.equal(b.db.data.transfers.size, 0);
});

test('an exception after the debit rolls back ledger, reserve, ticket, and request together', async () => {
  const f = fixture(), total = f.db.total(), command = f.command(); f.db.failAfterMove = 1;
  await assert.rejects(f.service.action(f.actor, command), hasCode('INJECTED_IO_FAILURE'));
  assert.equal(f.db.data.wallets.get('player-a'), 10000n); assert.equal(f.db.data.wallets.size, 4);
  assert.equal(f.db.data.tickets.size, 0); assert.equal(f.db.data.requests.size, 0); assert.equal(f.db.data.ledger.length, 0);
  f.db.failAfterMove = null;
  const recovery = await f.service.action(f.actor, { ...command, replayOnly: true });
  assert.equal(recovery.error.code, 'POPX_REQUEST_NOT_ACCEPTED');
  assert.equal((await f.service.action(f.actor, command)).disposition, 'rejected'); assert.equal(debitCount(f), 0); conserved(f, total);
});

test('receipt persistence failure after wallet movements also rolls back the entire action', async () => {
  const f = fixture(), command = f.command();
  f.store.saveRequest = async () => { throw serverError('INJECTED_RECEIPT_FAILURE', 503); };
  await assert.rejects(f.service.action(f.actor, command), hasCode('INJECTED_RECEIPT_FAILURE'));
  assert.equal(f.db.data.wallets.get('player-a'), 10000n); assert.equal(f.db.data.transfers.size, 0); assert.equal(f.db.data.tickets.size, 0);
});

test('replay-only miss wins serialization against a delayed original and creates no ticket', async () => {
  const f = fixture(), command = f.command(); let release;
  f.authority.pause = new Promise(resolve => { release = resolve; });
  const recovery = f.service.action(f.actor, { ...command, replayOnly: true });
  const original = f.service.action(f.actor, command);
  await new Promise(resolve => setImmediate(resolve)); release();
  const [a, b] = await Promise.all([recovery, original]);
  assert.equal(a.error.code, 'POPX_REQUEST_NOT_ACCEPTED'); assert.equal(b.error.code, a.error.code); assert.equal(b.replayed, true);
  assert.equal(debitCount(f), 0); assert.equal(f.db.data.requests.size, 1);
});

test('same request ID with a changed intent cannot overwrite an accepted receipt', async () => {
  const f = fixture(), command = f.command(), first = await f.service.action(f.actor, command);
  await assert.rejects(f.service.action(f.actor, { ...command, stake: '2.00' }), hasCode('REQUEST_ID_CONFLICT'));
  const replay = await f.service.action(f.actor, command); assert.deepEqual(replay.wallet_receipt, first.wallet_receipt); assert.equal(debitCount(f), 1);
});

test('queued cancellation refunds once and exhausts this slot for this same round', async () => {
  const f = fixture(), total = f.db.total(), placed = await place(f), command = f.ticketCommand(placed.ticket, 'cancel');
  const cancelled = await f.service.action(f.actor, command), again = await f.service.action(f.actor, command);
  assert.equal(cancelled.ticket.status, 'cancelled'); assert.equal(cancelled.wallet_receipt.credit, '1.00'); assert.equal(again.replayed, true);
  assert.equal(f.db.data.wallets.get('player-a'), 10000n); assert.equal((await place(f)).error.code, 'POPX_SLOT_ALREADY_USED');
  f.authority.nextRound(); f.setTime(1500); assert.equal((await place(f)).disposition, 'accepted'); conserved(f, total);
});

test('cancellation after the authoritative window closes cannot refund the stake', async () => {
  const f = fixture(), first = await place(f), cancel = f.ticketCommand(first.ticket, 'cancel');
  f.authority.advance('running'); f.setTime(1200);
  const result = await f.service.action(f.actor, cancel);
  assert.equal(result.disposition, 'rejected'); assert.equal(result.error.code, 'POPX_CANCELLATION_CLOSED');
  assert.equal(f.db.data.wallets.get('player-a'), 9900n);
});

test('disabled accepted tickets and a closed collect window follow native permissions, not multiplier alone', async () => {
  const f = fixture(), lock = f.authority.lock.bind(f.authority);
  f.authority.lock = async (...args) => {
    const lease = await lock(...args);
    return { ...lease, place: async input => ({ ...await lease.place(input), cancel_allowed: false }),
      assess: async row => ({ ...await lease.assess(row), cancel_allowed: false, cashout_allowed: false }) };
  };
  const placed = await place(f); assert.deepEqual(placed.ticket.allowed_actions, []);
  const cancelled = await f.service.action(f.actor, f.ticketCommand(placed.ticket, 'cancel'));
  assert.equal(cancelled.error.code, 'POPX_CANCELLATION_CLOSED');
  const active = await running(f); assert.equal(active.tickets[0].cashout_amount, '2.00'); assert.deepEqual(active.tickets[0].allowed_actions, []);
  const collected = await f.service.action(f.actor, f.ticketCommand(active.tickets[0], 'cashout'));
  assert.equal(collected.error.code, 'POPX_CASHOUT_UNAVAILABLE'); assert.equal(winCount(f), 0); assert.equal(f.db.data.wallets.get('player-a'), 9900n);
});

test('manual cashout credits the native authority quote once, with exact canonical receipt', async () => {
  const f = fixture(), total = f.db.total(); await place(f);
  const view = await running(f), command = f.ticketCommand(view.tickets[0], 'cashout');
  const paid = await f.service.action(f.actor, command), replay = await f.service.action(f.actor, command);
  assert.equal(paid.wallet_receipt.credit, '2.00'); assert.equal(paid.wallet_receipt.balance_after, '101.00');
  assert.equal(paid.wallet_receipt.entry_id, f.db.data.tickets.get(paid.ticket.ticket_id).settlement_transfer);
  assert.equal(f.db.data.transfers.get(paid.wallet_receipt.entry_id).kind, 'casino_win');
  assert.deepEqual(replay.wallet_receipt, paid.wallet_receipt); assert.equal(winCount(f), 1); conserved(f, total);
});

test('server reconciliation settles independent auto-cashout and loss without client activity', async () => {
  const f = fixture(), total = f.db.total();
  const first = await place(f, 1, { auto_cashout_bps: 15000 }), second = await place(f, 2);
  f.authority.advance('settled'); f.setTime(2000);
  f.authority.results.set(first.ticket.ticket_id, { status: 'cashed_out', payout_minor: '150', cashout_minor: null, cancel_allowed: false, cashout_allowed: false, reason: 'auto_cashout' });
  const summary = await f.service.reconcile(); assert.deepEqual(summary, { scannedUsers: 1, settled: 2 });
  assert.equal(f.db.data.tickets.get(first.ticket.ticket_id).status, 'cashed_out'); assert.equal(f.db.data.tickets.get(second.ticket.ticket_id).status, 'lost');
  assert.equal(f.db.data.wallets.get('player-a'), 9950n); assert.equal(winCount(f), 1);
  assert.deepEqual(await f.service.reconcile(), { scannedUsers: 0, settled: 0 }); conserved(f, total);
});

test('automatic settlement racing manual collect never pays the ticket twice', async () => {
  const f = fixture(), first = await place(f, 1, { auto_cashout_bps: 15000 }); const view = await running(f);
  const command = f.ticketCommand(view.tickets[0], 'cashout');
  f.authority.advance('running');
  f.authority.results.set(first.ticket.ticket_id, { status: 'cashed_out', payout_minor: '150', cashout_minor: null, cancel_allowed: false, cashout_allowed: false, reason: 'auto_cashout' });
  const [request] = await Promise.all([f.service.action(f.actor, command), f.service.reconcile()]);
  assert.equal(request.disposition, 'rejected'); assert.equal(request.error.code, 'POPX_TICKET_ALREADY_SETTLED');
  assert.equal(winCount(f), 1); assert.equal(f.db.data.wallets.get('player-a'), 10050n);
});

test('blocked accounts cannot place but server reconciliation can finish their prior obligations', async () => {
  const f = fixture(); await place(f); f.db.data.users.set('player-a', false);
  await assert.rejects(place(f, 2), hasCode('ACCOUNT_BLOCKED'));
  f.authority.advance('settled'); f.setTime(2000);
  assert.equal((await f.service.reconcile()).settled, 1);
  assert.equal(debitCount(f), 1); assert.equal(f.db.data.tickets.values().next().value.status, 'lost');
});

test('authority payout exceeding reserved liability is refused without changing money or ticket', async () => {
  const f = fixture(), first = await place(f, 1, { auto_cashout_bps: 15000 });
  f.authority.advance('settled'); f.setTime(2000);
  f.authority.results.set(first.ticket.ticket_id, { status: 'cashed_out', payout_minor: '1001', cashout_minor: null, cancel_allowed: false, cashout_allowed: false, reason: 'auto_cashout' });
  await assert.rejects(f.service.settleUser(f.actor.userId), hasCode('POPX_AUTHORITY_SETTLEMENT'));
  assert.equal(f.db.data.tickets.get(first.ticket.ticket_id).status, 'queued'); assert.equal(f.db.data.wallets.get('player-a'), 9900n); assert.equal(winCount(f), 0);
});

test('ticket facts cannot change without an authority version increment', async () => {
  const f = fixture(); await place(f);
  f.authority.advance('running', { version: 0 }); f.setTime(1200);
  await assert.rejects(f.service.state(f.actor), hasCode('POPX_AUTHORITY_VERSION_CONFLICT'));
  assert.equal(f.db.data.tickets.values().next().value.status, 'queued');
});

test('release closure blocks new bets while immutable replay and authorized cashout continue', async () => {
  const f = fixture(), command = f.command(), first = await f.service.action(f.actor, command); await running(f);
  f.admission.canPlace = async () => false; f.authority.ready = false;
  const view = await f.service.state(f.actor); assert.equal(view.release_ready, false);
  const collect = await f.service.action(f.actor, f.ticketCommand(view.tickets[0], 'cashout')); assert.equal(collect.disposition, 'accepted');
  const replay = await f.service.action(f.actor, command); assert.deepEqual(replay.ticket, first.ticket); assert.deepEqual(replay.wallet_receipt, first.wallet_receipt);
  assert.equal((await place(f, 2)).error.code, 'GAME_RELEASE_NOT_READY'); assert.equal(debitCount(f), 1);
});

test('absent cross-game integration and canonical revision guarantees keep admission closed', async () => {
  for (const property of ['cross_game_guards_installed', 'wallet_revision_covers_all_changes']) {
    const f = fixture(); f.admission[property] = false;
    assert.equal((await f.service.state(f.actor)).release_ready, false);
    assert.equal((await place(f)).error.code, 'GAME_RELEASE_NOT_READY'); assert.equal(debitCount(f), 0);
  }
});

test('foreign active-game guard prevents a new PopX ticket without changing that game', async () => {
  const f = fixture(); f.admission.assertNoForeignActive = async () => false;
  assert.equal((await place(f)).error.code, 'POPX_OTHER_ACTIVE_GAME'); assert.equal(f.db.data.tickets.size, 0); assert.equal(debitCount(f), 0);
});

test('re-login preserves accepted request ownership and returns the current session guard', async () => {
  const f = fixture(), command = f.command(), first = await f.service.action(f.actor, command), next = { ...f.actor, sessionId: 'd'.repeat(64) };
  const replay = await f.service.action(next, { ...command, replayOnly: true });
  assert.equal(replay.sessionId, next.sessionId); assert.deepEqual(replay.wallet_receipt, first.wallet_receipt);
  await assert.rejects(f.service.action(fixtureActor('player-b'), { ...command, replayOnly: true }), hasCode('POPX_COMMAND_IDENTITY'));
  assert.equal(debitCount(f), 1);
});

test('historical receipt survives external wallet changes and delayed response cannot rewind the view', async () => {
  const f = fixture(), command = f.command(), old = await f.service.action(f.actor, command);
  await f.db.shared.transaction('player-a', async tx => { await f.wallet.lock(tx, ['external-source', 'player-a']); await f.db.shared.move(tx, 'external-source', 'player-a', 500n, fixtureId(9990), 'player-a', 'fixture_external_credit', 'isolated'); await f.db.shared.changed(tx, 'player-a', 'fixture.credit', fixtureId(9990), {}); });
  const current = await f.service.state(f.actor), replay = await f.service.action(f.actor, { ...command, replayOnly: true });
  assert.equal(current.wallet.balance, '104.00'); assert.equal(current.wallet.revision, 2); assert.ok(current.revision > old.snapshot.revision);
  assert.strictEqual(mergeSnapshot(current, old.snapshot), current); assert.deepEqual(replay.wallet_receipt, old.wallet_receipt); assert.equal(replay.snapshot.wallet.balance, '104.00');
});

test('balance changes without an advancing canonical wallet revision are refused', async () => {
  const f = fixture(); const old = await f.service.state(f.actor); f.db.data.wallets.set('player-a', 10100n);
  await assert.rejects(f.service.state(f.actor), hasCode('POPX_WALLET_REVISION_CONFLICT'));
  assert.deepEqual(f.db.data.views.get('player-a').snapshot, old);
});

test('loss of the injected authority does not erase an accepted request', async () => {
  const f = fixture(), command = f.command(), first = await f.service.action(f.actor, command), authority = f.service.authority;
  f.service.authority = null; await assert.rejects(f.service.action(f.actor, { ...command, replayOnly: true }), hasCode('GAME_RELEASE_NOT_READY'));
  assert.equal(f.db.data.requests.size, 1); f.service.authority = authority;
  const recovered = await f.service.action(f.actor, { ...command, replayOnly: true }); assert.deepEqual(recovered.wallet_receipt, first.wallet_receipt); assert.equal(debitCount(f), 1);
});

test('accepted replay does not require a current betting lease for its historical round', async () => {
  const f = fixture(), command = f.command(), first = await f.service.action(f.actor, command);
  await f.service.action(f.actor, f.ticketCommand(first.ticket, 'cancel'));
  f.authority.nextRound(); f.setTime(1500);
  const lock = f.authority.lock.bind(f.authority);
  f.authority.lock = async (tx, request) => { assert.equal(request.roundIds.includes(command.round_id), false); return lock(tx, request); };
  const replay = await f.service.action(f.actor, { ...command, replayOnly: true });
  assert.deepEqual(replay.wallet_receipt, first.wallet_receipt); assert.equal(replay.snapshot.round.sequence, 2);
});

test('a delayed native quote crossing the bet close time cannot debit or create an orphan reserve', async () => {
  const f = fixture(), command = f.command(), lock = f.authority.lock.bind(f.authority);
  f.authority.lock = async (...args) => {
    const lease = await lock(...args), quote = lease.place;
    return { ...lease, place: async value => { const result = await quote(value); f.setTime(1000); return result; } };
  };
  await assert.rejects(f.service.action(f.actor, command), hasCode('POPX_BETTING_CLOSED'));
  assert.equal(f.db.data.wallets.size, 4); assert.equal(f.db.data.transfers.size, 0); assert.equal(f.db.data.requests.size, 0);
});

test('one invalid settlement cannot prevent another player from reconciling', async () => {
  const f = fixture(), a = await place(f, 1, { auto_cashout_bps: 15000 });
  const b = await place(f, 1, {}, fixtureActor('player-b'));
  f.authority.advance('settled'); f.setTime(2000);
  f.authority.results.set(a.ticket.ticket_id, { status: 'cashed_out', payout_minor: '1001', cashout_minor: null, cancel_allowed: false, cashout_allowed: false, reason: 'auto_cashout' });
  const result = await f.service.reconcile();
  assert.equal(result.scannedUsers, 2); assert.equal(result.settled, 1); assert.equal(result.failedUsers, 1);
  assert.equal(f.db.data.tickets.get(a.ticket.ticket_id).status, 'queued'); assert.equal(f.db.data.tickets.get(b.ticket.ticket_id).status, 'lost');
});

test('transaction trace follows player, round, owned tickets, then sorted canonical wallet locks', async () => {
  const f = fixture(); await place(f, 1); await place(f, 2);
  const chunks = []; for (const row of f.db.data.trace) { if (row.op === 'account') chunks.push([]); chunks.at(-1).push(row); }
  for (const rows of chunks) {
    assert.deepEqual(rows.slice(0, 3).map(row => row.op), ['account', 'authority', 'tickets']);
    const firstWallet = rows.findIndex(row => row.op === 'wallets'); assert.equal(firstWallet, 3);
    for (const entry of rows.filter(row => row.op === 'wallets')) assert.deepEqual(entry.ids, [...new Set(entry.ids)].sort());
    assert.deepEqual(rows[1].ids, [...new Set(rows[1].ids)].sort());
  }
});

test('scheduler is opt-in, has one in-flight reconciliation, and stop leaves no timer', async () => {
  let calls = 0, release, scheduled = 0, cleared = 0;
  const service = { reconcile: async () => { calls++; await new Promise(resolve => { release = resolve; }); } };
  const runner = createPopXReconciler(service, { setTimer: () => { scheduled++; return 1; }, clearTimer: () => { cleared++; } });
  assert.equal(calls, 0); runner.start(); runner.start(); await new Promise(resolve => setImmediate(resolve)); assert.equal(calls, 1);
  const stopping = runner.stop(); release(); await stopping;
  assert.equal(runner.running, false); assert.equal(scheduled, 0); assert.equal(cleared, 0);
});
