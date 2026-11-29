import test from 'node:test';
import assert from 'node:assert/strict';
import { validateSnapshot, mergeSnapshot } from './shared-round-contract.mjs';
import { createPopXClient } from './shared-round-client.mjs';
import { fixture, FIXTURE_MODEL } from './server/fixture.mjs';

test('optional native presentation clock requires an explicit running-round interval', async () => {
  const f = fixture(); f.authority.advance('running');
  const base = await f.service.state(f.actor);
  assert.doesNotThrow(() => validateSnapshot(base, FIXTURE_MODEL));
  const valid = { ...base, round: { ...base.round, cashout_window: { opens_at: 100, closes_at: 2100 } } };
  assert.deepEqual(validateSnapshot(valid, FIXTURE_MODEL).round.cashout_window, { opens_at: 100, closes_at: 2100 });
  for (const clock of [{ opens_at: 100, closes_at: 100 }, { opens_at: 200, closes_at: 100 },
    { opens_at: -1, closes_at: 100 }, { opens_at: '100', closes_at: 2100 },
    { opens_at: 100, closes_at: 2100, permitted: true }, { duration: 2000 }]) {
    assert.throws(() => validateSnapshot({ ...base, round: { ...base.round, cashout_window: clock } }, FIXTURE_MODEL), /POPX_CASHOUT_WINDOW/);
  }
  assert.throws(() => validateSnapshot({ ...valid, round: { ...valid.round, phase: 'settled' } }, FIXTURE_MODEL), /POPX_CASHOUT_WINDOW/);
});

test('native cashout-window changes require a new authoritative round version', async () => {
  const f = fixture(); f.authority.advance('running');
  const base = await f.service.state(f.actor);
  const first = validateSnapshot({ ...base, round: { ...base.round, cashout_window: { opens_at: 100, closes_at: 2100 } } }, FIXTURE_MODEL);
  const changed = validateSnapshot({ ...first, revision: first.revision + 1,
    round: { ...first.round, cashout_window: { opens_at: 100, closes_at: 3100 } } }, FIXTURE_MODEL);
  assert.throws(() => mergeSnapshot(first, changed), /POPX_ROUND_VERSION_CONFLICT/);
  const next = validateSnapshot({ ...changed, round: { ...changed.round, version: first.round.version + 1 } }, FIXTURE_MODEL);
  assert.equal(mergeSnapshot(first, next).round.cashout_window.closes_at, 3100);
  assert.equal(mergeSnapshot(next, first), next, 'Delayed visual timing cannot replace a newer round');
});

test('an open global presentation window cannot grant a forbidden ticket cashout', async () => {
  const f = fixture(), values = new Map(); let posts = 0, allowWindow = false;
  const storage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), removeItem: key => values.delete(key) };
  const client = createPopXClient({ model: FIXTURE_MODEL, storage, now: () => 0,
    transport: {
      state: async () => {
        const raw = await f.service.state(f.actor);
        if (!allowWindow) return raw;
        return { ...raw, revision: raw.revision + 1, round: { ...raw.round, cashout_window: { opens_at: 100, closes_at: 2100 } },
          tickets: raw.tickets.map(ticket => ({ ...ticket, allowed_actions: [] })) };
      },
      send: async (command, { replayOnly }) => { posts++; return f.service.action(f.actor, { ...command, ...(replayOnly ? { replayOnly: true } : {}) }); },
    } });
  await client.connect(); await client.place(1); f.authority.advance('running'); allowWindow = true; await client.refresh();
  assert.equal(client.snapshot().panels[0].controls.cashout, false);
  await assert.rejects(client.cashout(1), /POPX_ACTION_UNAVAILABLE/);
  assert.equal(posts, 1); assert.equal(f.db.data.wallets.get('player-a'), 9900n); assert.equal(values.size, 0);
  client.dispose();
});
