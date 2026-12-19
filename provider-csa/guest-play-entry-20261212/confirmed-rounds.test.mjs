import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { coverCards, keepDelivery, publicPage, shareLanding } from '../restore-games-20261215/confirmed-rounds.mjs';

test('retention never acknowledges a delayed/failed job or posts a second request', async () => {
  for (const status of ['OK', 'ERROR']) {
    const pending = Promise.withResolvers();
    const work = [];
    let done = false;
    const job = keepDelivery({ waitUntil: p => work.push(p) }, pending.promise);
    assert.equal(job, pending.promise);
    job.then(() => { done = true; });
    await Promise.resolve();
    assert.equal(done, false);
    assert.equal(work.length, 1);
    pending.resolve({ status });
    assert.deepEqual(await job, { status });
    await Promise.all(work);
  }
  const lost = Promise.reject(Error('unconfirmed'));
  await assert.rejects(keepDelivery({ waitUntil: () => { throw Error('already closed'); } }, lost), /unconfirmed/);
});

test('two gallery mounts share their in-flight read and recover from failure', async () => {
  const landing = shareLanding();
  const pending = Promise.withResolvers();
  let count = 0;
  const start = () => { count++; return pending.promise; };
  const first = landing(start);
  assert.equal(first, landing(start));
  assert.equal(count, 1);
  pending.reject(Error('interrupted'));
  await assert.rejects(first, /interrupted/);
  assert.equal(await landing(async () => 'fresh results'), 'fresh results');
});

test('only public catalogue reads bound their wait, including a stalled JSON body', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const controller = new AbortController();
  const read = async (path, signal) => {
    assert.equal(path, '/api/csa/lobby?offset=0&filter=all');
    return { ok: true, json: () => new Promise((_, reject) =>
      signal.addEventListener('abort', () => reject(Error('interrupted')), { once: true })) };
  };
  const job = publicPage('offset=0&filter=all', controller, read, () => assert.fail());
  await Promise.resolve();
  t.mock.timers.tick(4000);
  assert.equal(controller.signal.aborted, false);
  t.mock.timers.tick(8000);
  await assert.rejects(job, /interrupted/);
});

test('game grid omits discarded forms while the native detail action remains', () => {
  const sheet = 'function sheet(){ return createPlayForm(game.playPath); }\n';
  const source = sheet + "function cardFor(game){\n card.append(coverButton);\n const details=element('div','restored-game-details');\n createPlayForm(game.playPath);\n card.append(details);return card;\n}\nfunction selectedGames(){}";
  const patched = coverCards(source);
  assert.ok(patched.startsWith(sheet));
  assert.match(patched, /card\.append\(coverButton\);\n return card;/);
  assert.equal(patched.split('createPlayForm(').length, 2);
  assert.equal(coverCards(patched), patched);
  const changed = source.replace('card.append(coverButton);', 'newLayout();');
  assert.equal(coverCards(changed), changed);
});

// Run with the exact built worker directory, containing source only. The
// injected transport never connects to a wallet or sends money.
const root = process.env.SUPERWIN_PROVIDER_FIXTURE;
if (root) test('verified deliveries survive disconnect without mixing players or bypassing a refusal', async () => {
  const { walletDelivery } = await import(pathToFileURL(join(root, 'wallet-delivery.mjs')));
  const env = { CSA_KEY_ID: 'qa', CSA_SECRET: 'local-only-fixture' };
  const retained = [], sent = [];
  const ctx = { waitUntil: p => retained.push(p) };
  const reply = Promise.withResolvers();
  const signal = new AbortController();
  const send = async (_, path, request) => {
    assert.equal(path, '/api/csa/wallet');
    sent.push(request);
    const message = await request.json();
    if (message.player_id === 'B') return Response.json({ status: 'OK', balance: 2000 });
    await reply.promise;
    return Response.json({ status: 'ERROR' });
  };
  function post(player, valid = true, type = 'credit') {
    const body = JSON.stringify({type, amount: 1700, player_id: player, transaction_id: 'receipt-' + player, round_id: 'r1', currency: 'ETB'});
    const ts = String(Math.floor(Date.now() / 1000));
    const sig = createHmac('sha256',env.CSA_SECRET).update(ts + '.' + body).digest('hex');
    const request = new Request('https://wallet.invalid/api/csa/wallet', {
      method: 'POST', body, signal: signal.signal, headers: {
        'content-type': 'application/json', 'x-csa-key-id': 'qa', 'x-csa-timestamp': ts, 'x-csa-signature': valid ? sig : 'invalid'
      }
    });
    return walletDelivery(env, request, send, ctx);
  }
  assert.deepEqual(await post('A', false), { status: 'ERROR' });
  assert.equal(sent.length, 0);
  assert.equal(retained.length, 0);
  const first = post('A'), duplicate = post('A');
  assert.deepEqual(await post('B'), { status: 'OK', balance: 2000 });
  for (let i = 0; retained.length < 3 && i < 100; i++) await new Promise(resolve => setTimeout(resolve, 5));
  assert.equal(sent.length, 2);
  assert.equal(retained.length, 3);
  assert.equal((await post('B', true, 'balance')).status, 'OK');
  assert.equal(retained.length, 3);
  signal.abort();
  assert.ok(sent.every(r => !r.signal.aborted));
  reply.resolve();
  await Promise.all(retained);
  assert.deepEqual(await Promise.all([first, duplicate]), [{status: 'ERROR'}, {status: 'ERROR'}]);
  assert.equal(sent.length, 3);
});
