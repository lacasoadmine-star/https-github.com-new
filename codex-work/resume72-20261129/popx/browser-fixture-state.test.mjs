import test from 'node:test';
import assert from 'node:assert/strict';
import { createBrowserFixture, FIXTURE_MODEL, FIXTURE_ORIGIN } from './browser-fixture-state.mjs';
import { createPopXClient } from './shared-round-client.mjs';
import { cascadeMotion } from './popx-presentation.mjs';

test('the browser receipt fixture refuses production, localhost and another invalid host', () => {
  for (const origin of ['https://superwin-player.apdiy61.workers.dev', 'http://localhost', 'https://other.invalid', undefined]) {
    assert.throws(() => createBrowserFixture({ origin }), /FIXTURE_ORIGIN_REQUIRED/);
  }
});

test('the fixture drives the actual client through refusal, independent tickets, refund, cascade and delayed old receipt', async () => {
  const f = createBrowserFixture({ origin: FIXTURE_ORIGIN }), values = new Map();
  const storage = { getItem: k => values.get(k) ?? null, setItem: (k, v) => values.set(k, v), removeItem: k => values.delete(k) };
  const client = createPopXClient({ model: FIXTURE_MODEL, storage, transport: { state: async () => f.snapshot(), send: (command, { replayOnly }) => f.action({ ...command, ...(replayOnly ? { replayOnly: true } : {}) }) } });
  await client.connect(); f.behavior({ reject: true }); assert.equal((await client.place(1)).disposition, 'rejected');
  assert.equal(client.snapshot().panels[0].controls.bet, true); assert.equal(f.snapshot().wallet.balance, '100.00');
  await client.place(1); client.setDraft(2, { stake: '2.00' }); await client.place(2);
  assert.equal(f.snapshot().wallet.balance, '97.00'); await client.cancel(2); assert.equal(f.snapshot().wallet.balance, '99.00');
  f.running(); await client.refresh(); const before = f.snapshot().round; f.cascade();
  assert.equal(cascadeMotion(before, f.snapshot().round).moves.length, 24); await client.refresh();
  f.behavior({ hold: 'old-cashout' }); const result = client.cashout(1);
  for (let attempt = 0; attempt < 20 && !f.diagnostics().heldResponses.length; attempt++) await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(f.diagnostics().heldResponses, ['old-cashout']); f.externalBalance('250.00'); await client.refresh(); f.release('old-cashout'); await result;
  assert.equal(client.snapshot().snapshot.wallet.balance, '250.00'); assert.equal(values.size, 0);
  assert.equal(f.diagnostics().productionTransactions, 0); assert.equal(f.diagnostics().acceptedCommands, 4); client.dispose();
});
