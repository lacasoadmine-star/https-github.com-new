import test from 'node:test';
import assert from 'node:assert/strict';
import { fixture, fixtureActor } from './fixture.mjs';
import { createRetainedPopXAuthenticator, createPopXHttpHandler } from './http.mjs';

function setup() {
  const f = fixture(); let verifiedBody = null;
  const authenticate = createRetainedPopXAuthenticator({ sharedWallet: f.db.shared, engineSecret: 'isolated-test-value',
    verifyNative: async (request, raw) => { verifiedBody = raw; return request.headers.get('X-Fixture-Authenticated') === 'yes' ? 'isolated-subject' : null; },
    resolveSessionUser: async () => 'player-a', accountScopeFor: async user => fixtureActor(user).account_scope, currentSessionGuard: async () => f.actor.sessionId });
  const handler = createPopXHttpHandler({ service: f.service, authenticate, readNativeBody: request => request.text(), statePath: '/fixture/state', actionPath: '/fixture/action', previous: async () => new Response('retained', { status: 202 }) });
  const request = (command, headers = {}) => new Request('https://popx-fixture.invalid/fixture/action', { method: 'POST', headers: { 'content-type': 'application/json', 'X-Fixture-Authenticated': 'yes', 'X-Zplay-Library-Session': f.actor.sessionId, ...headers }, body: JSON.stringify(command) });
  return { ...f, handler, request, body: () => verifiedBody };
}

test('existing native signature verification receives the exact body and canonical owner is server-derived', async () => {
  const f = setup(), command = f.command(), response = await f.handler(f.request(command));
  assert.equal(response.status, 200); const value = await response.json(); assert.equal(value.disposition, 'accepted'); assert.equal(f.body(), JSON.stringify(command));
  assert.equal(f.db.data.tickets.values().next().value.user_id, 'player-a');
});
test('unauthenticated and mismatched session guards cannot reach a transaction', async () => {
  for (const headers of [{ 'X-Fixture-Authenticated': 'no' }, { 'X-Zplay-Library-Session': 'f'.repeat(64) }]) {
    const f = setup(), response = await f.handler(f.request(f.command(), headers)); assert.equal(response.status, 401); assert.equal(f.db.data.trace.length, 0);
  }
});
test('account scope is never accepted as authentication or as a replacement owner', async () => {
  const f = setup(), response = await f.handler(f.request(f.command(1, { account_scope: fixtureActor('player-b').account_scope })));
  assert.equal(response.status, 503); assert.equal((await response.json()).error, 'POPX_COMMAND_IDENTITY'); assert.equal(f.db.data.transfers.size, 0);
});
test('unrelated routes retain the existing handler and route factories have no default production path', async () => {
  const f = setup(); assert.equal((await f.handler(new Request('https://popx-fixture.invalid/old-game'))).status, 202);
  assert.throws(() => createPopXHttpHandler({ service: f.service, authenticate: async () => f.actor, readNativeBody: request => request.text(), previous: async () => new Response() }), /POPX_EXPLICIT_ROUTES_REQUIRED/);
});
test('JSON type and announced body size are bounded before authentication or wallet access', async () => {
  const f = setup();
  assert.equal((await f.handler(f.request(f.command(), { 'content-type': 'text/plain' }))).status, 415);
  assert.equal((await f.handler(f.request(f.command(), { 'content-length': '20000' }))).status, 413);
  assert.equal(f.db.data.trace.length, 0);
});
test('GET state requires authenticated Player identity and never places a bet', async () => {
  const f = setup(), request = new Request('https://popx-fixture.invalid/fixture/state', { headers: { 'X-Fixture-Authenticated': 'yes' } });
  const response = await f.handler(request); assert.equal(response.status, 200); assert.equal((await response.json()).authenticated, true); assert.equal(f.db.data.transfers.size, 0);
});
