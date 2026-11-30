import test from 'node:test';
import assert from 'node:assert/strict';
import { createPopXClient, journalKey } from './shared-round-client.mjs';
import { createPopXTransport } from './shared-round-transport.mjs';
import { createPopXHttpHandler, createRetainedPopXAuthenticator } from './server/http.mjs';
import { fixture, fixtureActor, FIXTURE_MODEL } from './server/fixture.mjs';

// The actual client, JSON HTTP boundary, settlement service and canonical-wallet
// adapter are composed here. Only the database, auth subject and round authority
// are synthetic; this fetcher has no network fallback or production origin.
const ORIGIN = 'https://popx-composition.invalid';
function integrated() {
  const f = fixture(), values = new Map(), requests = [];
  const storage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), removeItem: key => values.delete(key) };
  const authenticate = createRetainedPopXAuthenticator({
    sharedWallet: f.db.shared, engineSecret: 'isolated-composition-test',
    verifyNative: async request => request.headers.get('X-Fixture-Authenticated') === 'yes' ? 'fixture-subject' : null,
    resolveSessionUser: async () => f.actor.userId,
    accountScopeFor: async user => fixtureActor(user).account_scope,
    currentSessionGuard: async () => f.actor.sessionId,
  });
  const handler = createPopXHttpHandler({ service: f.service, authenticate, readNativeBody: request => request.text(),
    statePath: '/fixture/state', actionPath: '/fixture/action', previous: async () => { throw Error('UNEXPECTED_ROUTE'); } });
  let afterResponse = async response => response;
  const fetcher = async (url, options) => {
    const target = new URL(url);
    assert.equal(target.origin, ORIGIN, 'No external request is permitted');
    const headers = new Headers(options.headers); headers.set('X-Fixture-Authenticated', 'yes');
    const command = options.body ? JSON.parse(options.body) : null;
    requests.push({ method: options.method, path: target.pathname, command });
    const response = await handler(new Request(url, { ...options, headers }));
    return afterResponse(response, command);
  };
  const transport = createPopXTransport({ origin: ORIGIN, statePath: '/fixture/state', actionPath: '/fixture/action', fetcher });
  const makeClient = () => createPopXClient({ model: FIXTURE_MODEL, transport, storage });
  return { ...f, values, requests, makeClient, client: makeClient(), intercept: fn => { afterResponse = fn; } };
}

test('actual client → HTTP → canonical settlement composes two tickets, cancellation and native-quoted cashout', async () => {
  const f = integrated(), total = f.db.total(), c = f.client;
  await c.connect();
  assert.equal(c.snapshot().snapshot.wallet.balance, '100.00');
  c.setDraft(2, { stake: '2.00' });
  assert.equal((await c.place(1)).disposition, 'accepted');
  assert.equal((await c.place(2)).disposition, 'accepted');
  assert.equal(c.snapshot().snapshot.wallet.balance, '97.00');
  assert.equal(c.snapshot().panels[0].ticket.round_id, c.snapshot().panels[1].ticket.round_id);
  assert.equal((await c.cancel(2)).disposition, 'accepted');
  assert.equal(c.snapshot().snapshot.wallet.balance, '99.00');
  f.authority.advance('running'); await c.refresh();
  assert.equal(c.snapshot().panels[0].controls.cashout, true);
  const receipt = await c.cashout(1);
  assert.equal(receipt.disposition, 'accepted');
  assert.equal(c.snapshot().snapshot.wallet.balance, '101.00');
  assert.equal(f.db.total(), total);
  assert.equal(f.db.data.requests.size, 4);
  assert.equal(f.values.size, 0);
  assert(f.requests.every(r => ['/fixture/state', '/fixture/action'].includes(r.path)));
  c.dispose();
});

test('a committed HTTP response lost in transit recovers the same receipt after reconnect without another stake', async () => {
  const f = integrated(), c = f.client;
  await c.connect(); let loseOnce = true;
  f.intercept(async (response, command) => {
    if (command?.action === 'place' && !command.replayOnly && loseOnce) { loseOnce = false; throw new TypeError('Synthetic connection loss after server commit'); }
    return response;
  });
  await assert.rejects(c.place(1), /Synthetic connection loss/);
  assert.equal(f.db.data.wallets.get('player-a'), 9900n);
  const key = journalKey(f.actor.account_scope, 1), original = JSON.parse(f.values.get(key)).command;
  assert.equal(c.snapshot().panels[0].controls.recover, true);
  c.dispose();
  f.authority.advance('settled');
  const reconnected = f.makeClient(); await reconnected.connect();
  const recovered = await reconnected.recover(1);
  assert.equal(recovered.disposition, 'accepted'); assert.equal(recovered.replayed, true);
  assert.equal(reconnected.snapshot().snapshot.wallet.balance, '99.00');
  assert.equal(reconnected.snapshot().panels[0].ticket.status, 'lost');
  const posts = f.requests.filter(r => r.method === 'POST');
  assert.equal(posts.length, 2);
  assert.equal(posts[1].command.request_id, original.request_id);
  assert.equal(posts[1].command.replayOnly, true);
  assert.equal(f.db.data.requests.size, 1);
  assert.equal(f.values.size, 0);
  reconnected.dispose();
});

test('a delayed first-panel canonical receipt cannot replace the newer two-panel wallet snapshot', async () => {
  const f = integrated(), c = f.client; await c.connect();
  let release, reached;
  const held = new Promise(resolve => { reached = resolve; });
  f.intercept(async (response, command) => {
    if (command?.action === 'place' && command.slot === 1) {
      reached(); return new Promise(resolve => { release = () => resolve(response); });
    }
    return response;
  });
  const first = c.place(1); await held;
  c.setDraft(2, { stake: '2.00' }); await c.place(2);
  assert.equal(c.snapshot().snapshot.wallet.balance, '97.00');
  const revision = c.snapshot().snapshot.wallet.revision;
  release(); await first;
  assert.equal(c.snapshot().snapshot.wallet.balance, '97.00');
  assert.equal(c.snapshot().snapshot.wallet.revision, revision);
  assert.equal(f.db.data.requests.size, 2);
  assert.equal(f.values.size, 0);
  c.dispose();
});
