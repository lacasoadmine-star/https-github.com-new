import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {test} from 'node:test';
import {AGENT_SCRIPT, installAgentAssetCache} from './agent-dashboard-cache-20261225.mjs';
import {applyAgentCache} from './apply-agent-dashboard-cache-20261225.mjs';

const program = '/* isolated public Agent fixture */\nexport const value = "ETB";\n';
const approved = {...AGENT_SCRIPT, bytes: Buffer.byteLength(program), sha256: createHash('sha256').update(program).digest('hex')};
const origin = 'https://agentsystem.superwinn.net';
const asset = origin + approved.path + approved.query;
const js = () => new Response(program, {headers: {'content-type': 'application/javascript; charset=utf-8', 'cache-control': 'private, no-store'}});
function harness(factory = js, cacheOverride) {
  const requests = [], entries = new Map(), pending = [];
  let time = 100000;
  const cache = cacheOverride || {async match(key) {return entries.get(key.url)?.clone();}, async put(key, response) {entries.set(key.url, response);}};
  const previous = {scheduled() {return 'retained';}, async fetch(request, env, ctx) {requests.push({request, env, ctx}); return factory(request);}};
  const worker = installAgentAssetCache(previous, {approved, cache, now: () => time});
  const env = {untouched: true}, ctx = {waitUntil(promise) {pending.push(promise);}};
  return {worker, entries, requests, advance(ms) {time += ms;}, async read(url = asset, init) {const response = await worker.fetch(new Request(url, init), env, ctx); await Promise.all(pending); return response;}, env, ctx};
}

test('the current workspace query caches exact public bytes and skips repeated presentation work', async () => {
  const h = harness();
  const first = await h.read();
  assert.equal(first.headers.get('x-superwin-agent-program-cache'), 'MISS');
  assert.equal(await first.text(), program);
  const second = await h.read(asset, {headers: {cookie: 'isolated-agent-session'}});
  assert.equal(second.headers.get('x-superwin-agent-program-cache'), 'HIT');
  assert.equal(await second.text(), program);
  assert.equal(h.requests.length, 1);
  assert.equal(h.worker.scheduled(), 'retained');
});

test('a hit uses remaining lifetime and cannot renew an expired program', async () => {
  const h = harness(); await h.read(); h.advance(44000);
  assert.match((await h.read()).headers.get('cache-control'), /max-age=16,/);
  h.advance(16000); await h.read(); assert.equal(h.requests.length, 2);
});

test('ETag revalidation returns an empty 304 only for the reviewed existing bytes', async () => {
  const h = harness(); const first = await h.read();
  const response = await h.read(asset, {headers: {'if-none-match': 'W/' + first.headers.get('etag')}});
  assert.equal(response.status, 304); assert.equal(await response.text(), '');
  assert.equal(h.requests.length, 1);
});

for (const [label, url, init] of [
  ['private Owner panel', origin + approved.path + '?panel=private-v1&request=fixture'],
  ['game wallet panel', origin + approved.path + '?panel=game-wallet-v1&request=fixture'],
  ['unknown revision', origin + approved.path + '?workspace=changed'],
  ['no query', origin + approved.path],
  ['asset suffix', origin + approved.path + '/other' + approved.query],
  ['login', origin + '/api/login', {method:'POST', body:'isolated-login'}],
  ['balance', origin + '/api/wallet'],
  ['Owner planning', origin + '/api/owner/rounds', {method:'POST',body:'isolated-owner-plan'}],
  ['financial write', origin + '/api/transfer', {method:'POST',body:'isolated-transfer'}],
  ['Player game', 'https://superwinn.net/games/csa_58051'],
  ['Player script', 'https://superwinn.net' + approved.path + approved.query],
  ['HEAD', asset, {method:'HEAD'}],
  ['range', asset, {headers:{range:'bytes=0-10'}}],
]) test(label + ' delegates the exact original request and response', async () => {
  const response = new Response('retained', {status:403,headers:{'set-cookie':'isolated=retained'}});
  const h = harness(() => response); const request = new Request(url, init);
  const actual = await h.worker.fetch(request, h.env, h.ctx);
  assert.equal(actual, response); assert.equal(h.requests[0].request, request);
  assert.equal(h.requests[0].env, h.env); assert.equal(h.requests[0].ctx, h.ctx);
  if(init?.body) assert.equal(await h.requests[0].request.text(), init.body);
  assert.equal(h.entries.size, 0);
});

for (const [label, factory] of [
  ['changed script', () => new Response(program.replace('ETB','USD'),{headers:{'content-type':'application/javascript'}})],
  ['personalized cookie', () => new Response(program,{headers:{'content-type':'application/javascript','set-cookie':'isolated=private'}})],
  ['cookie variation', () => new Response(program,{headers:{'content-type':'application/javascript','vary':'Cookie'}})],
  ['login HTML', () => new Response('<form>Login</form>',{headers:{'content-type':'text/html'}})],
  ['server failure', () => new Response('Unavailable',{status:503})],
  ['redirect', () => new Response(null,{status:302,headers:{location:'/login'}})],
]) test(label + ' is served unchanged and never cached', async () => {
  const original = factory(), h = harness(() => original);
  assert.equal(await h.read(), original); assert.equal(h.entries.size, 0);
});

test('cache lookup and storage failures still deliver the original Agent program', async () => {
  const h = harness(js, {match() {throw Error('isolated cache unavailable');}, put() {throw Error('isolated cache unavailable');}});
  assert.equal(await (await h.read()).text(), program);
  assert.equal(await (await h.read()).text(), program);
  assert.equal(h.requests.length, 2);
});

test('explicit browser refresh checks the origin again', async () => {
  const h = harness(); await h.read();
  await h.read(asset,{headers:{'cache-control':'max-age=0'}});
  assert.equal(h.requests.length,2);
});

test('foreign stored digests are rejected', async () => {
  const h = harness(); await h.read();
  const [key, entry] = [...h.entries][0]; const headers = new Headers(entry.headers);
  headers.set('x-superwin-agent-program-sha256','different');
  h.entries.set(key,new Response(program,{headers})); await h.read();
  assert.equal(h.requests.length,2);
});

test('entry patch retains every original byte apart from the default-export binding', () => {
  const source = "import previous from '../entry.mjs'\nexport * from '../entry.mjs'\nexport default installRounds(previous, originalApi, originalUi)";
  const hash = createHash('sha256').update(source).digest('hex');
  const candidate = applyAgentCache(source,hash);
  assert.ok(candidate.startsWith(source.replace('export default installRounds(', 'const superwinAgentPresentation = installRounds(')));
  assert.ok(candidate.endsWith('export default installAgentAssetCache(superwinAgentPresentation);\n'));
  assert.throws(()=>applyAgentCache(source+'\n',hash),/source changed/);
});
