// Local audit only: retained Worker modules plus in-memory storage and .invalid requests.
// This does not enable a game, contact Cloudflare/Railway, or create a product wallet.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash, webcrypto} from 'node:crypto';
import vm from 'node:vm';

const [moduleRoot, baselineFile, outputFile] = process.argv.slice(2);
assert(moduleRoot && baselineFile && outputFile,
  'Usage: node --experimental-vm-modules source-transport-audit.mjs MODULE_ROOT BASELINE_JSON OUTPUT_JSON');
globalThis.crypto ??= webcrypto;
let forbiddenNetworkCalls = 0;
globalThis.fetch = async () => { forbiddenNetworkCalls++; throw Error('NETWORK_FORBIDDEN_IN_AUDIT'); };
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const baseline = JSON.parse(await fs.readFile(baselineFile, 'utf8'));
const modules = [
  'restoration-router.mjs', 'restoration-assets.mjs', 'zplay-restoration-entry-r1.mjs',
  'independent74-entry-r18.mjs', 'independent74-gateway-r17.mjs',
  'independent74-gateway-r18.mjs', 'independent74-demo-gateway-r17.mjs',
  'independent74-demo-r17.mjs', 'independent74-assets-r17.mjs',
  'independent74-connected-assets-r18.mjs', 'independent74-catalog-r17.mjs',
];
const sourcePins = [];
for (const name of modules) {
  const bytes = await fs.readFile(path.join(moduleRoot, name));
  const expected = baseline.inventory.find(entry => entry.name === name);
  assert(expected, `Missing baseline module: ${name}`);
  assert.equal(bytes.length, expected.bytes, `Size changed: ${name}`);
  assert.equal(digest(bytes), expected.sha256, `Hash changed: ${name}`);
  sourcePins.push({name, bytes: bytes.length, sha256: digest(bytes), baselineMatched: true});
}
const localImport = name => import(pathToFileURL(path.join(moduleRoot, name)).href);
const [{restorationAssets}, engine, {createDemoGateway}, {createGateway}, {loadAssets}] = await Promise.all([
  localImport('restoration-assets.mjs'), localImport('independent74-demo-r17.mjs'),
  localImport('independent74-demo-gateway-r17.mjs'), localImport('independent74-gateway-r18.mjs'),
  localImport('independent74-connected-assets-r18.mjs'),
]);
const assets = await loadAssets();
const gameId = 'ind74_official_popx';
const accountGames = engine.account74Catalog();
const accountGame = accountGames.find(game => game.id === gameId);
const demoGame = engine.demo74Catalog().games.find(game => game.id === gameId);
assert.equal(accountGame.accepting, false);
assert.equal(demoGame.accepting, true);
assert.equal(accountGame.cascadeRules.sharedSessionImplemented, false);
const checks = [];
const passed = (name, evidence) => checks.push({name, passed: true, ...evidence});

// Transactional test double: failures discard all draft writes; nothing persists outside this process.
let records = new Map();
const context = {storage: {async transaction(work) {
  const draft = new Map([...records].map(([key, value]) => [key, structuredClone(value)]));
  const result = await work({
    async get(key) { return structuredClone(draft.get(key)); },
    async put(key, value) { draft.set(key, structuredClone(value)); },
  });
  records = draft;
  return result;
}}};
let clock = 100_000, randomValue = 0, serial = 0;
const uuid = () => `00000000-0000-4000-8000-${String(++serial).padStart(12, '0')}`;
const transportLog = [];
const rawPosts = [];
let unexpectedLegacyCalls = 0;
const gateway = createDemoGateway({previous: {async fetch() {
  unexpectedLegacyCalls++; throw Error('Guest demo must not call the account service');
}}});
const env = {LOCAL_DEMO_WALLETS: {
  idFromName(name) { assert.match(name, /^independent74-demo:[a-f0-9]{64}$/); return name; },
  get() { return {fetch(request) {
    assert.equal(new URL(request.url).origin, 'https://independent74-demo.internal');
    return engine.handleDemo74Request(context, request,
      {now: () => clock, random: () => randomValue, uuid});
  }}; },
}};
const fetchDemo = async (url, options = {}) => {
  const target = new URL(url, 'https://popx-fixture.invalid');
  assert.equal(target.origin, 'https://popx-fixture.invalid');
  assert(target.pathname.startsWith('/independent74/demo-api/'));
  const headers = new Headers(options.headers);
  headers.set('cookie', '__Host-ind74_demo=' + 'a'.repeat(64));
  if (options.method === 'POST') {
    headers.set('origin', target.origin);
    rawPosts.push(JSON.parse(options.body));
  }
  const response = await gateway(new Request(target, {...options, headers}), env, {});
  transportLog.push({path: target.pathname, method: options.method ?? 'GET', status: response.status});
  return response;
};
const {MachineAccountClient} = await import('data:text/javascript;base64,' +
  Buffer.from(assets['/machine74-api.mjs'].body).toString('base64'));
const pending = new Map();
const client = new MachineAccountClient({mode: 'demo', fetchImpl: fetchDemo, newId: uuid,
  storage: {getItem: key => pending.get(key) ?? null,
    setItem: (key, value) => pending.set(key, value), removeItem: key => pending.delete(key)}});
const initial = await client.state(gameId);
assert.equal(initial.balance, '10000.00');
assert.equal(initial.currency, 'DEMO');
assert.equal(initial.round, null);
passed('Existing demo gateway and actual client initialize virtual state', {balance: initial.balance, currency: initial.currency});

const started = await client.start('1.00');
assert.equal(started.balance, '9999.00');
assert.equal(started.round.status, 'active');
assert.equal(started.round.grid.length, 5);
assert(started.round.grid.every(row => row.length === 6));
assert.equal(started.round.multiplierBps, 11500);
passed('Existing cascade evaluator accepts one virtual stake and supplies a 6 by 5 board',
  {balance: started.balance, multiplierBps: started.round.multiplierBps, rows: 5, columns: 6});
const post = async body => {
  const response = await fetchDemo('/independent74/demo-api/action', {method: 'POST',
    headers: {'content-type': 'application/json', 'x-demo-session-guard': initial.sessionGuard},
    body: JSON.stringify(body)});
  return {status: response.status, body: await response.json()};
};
const startBody = structuredClone(rawPosts[0]);
const duplicateStart = await post(startBody);
assert.equal(duplicateStart.status, 200);
assert.equal(duplicateStart.body.replayed, true);
assert.equal(duplicateStart.body.current_balance, '9999.00');
passed('Replaying the same virtual start does not debit again', {balance: duplicateStart.body.current_balance});
const secondTicket = await post({...startBody, request_id: uuid()});
assert.equal(secondTicket.status, 409);
assert.equal(secondTicket.body.error.code, 'FINISH_ACTIVE_ROUND:' + gameId);
passed('A second concurrent PopX ticket is unsupported by the retained transport',
  {status: secondTicket.status, code: secondTicket.body.error.code});

clock += 1500;
const advanced = await client.state(gameId);
assert.equal(advanced.round.multiplierBps, 14000);
assert.equal(advanced.round.version, 1);
assert(advanced.round.outcome.survivorMoves.length > 0);
assert(advanced.round.outcome.removedPositions.length >= 8);
passed('Server-time reconciliation advances the authored cascade with survivor moves',
  {multiplierBps: advanced.round.multiplierBps, version: advanced.round.version});
const collected = await client.act('collect');
assert.equal(collected.round.status, 'settled');
assert.equal(collected.round.payoutMinor, '140');
assert.equal(collected.balance, '10000.40');
const collectBody = structuredClone(rawPosts.at(-1));
const duplicateCollect = await post(collectBody);
assert.equal(duplicateCollect.status, 200);
assert.equal(duplicateCollect.body.replayed, true);
assert.equal(duplicateCollect.body.current_balance, '10000.40');
const history = await client.history(gameId);
assert.equal(history.length, 1);
assert.equal(history[0].payoutMinor, '140');
passed('Collect, immutable replay, and history work on virtual funds only',
  {payoutMinor: '140', balance: collected.balance, historyEntries: history.length});
clock += 1;
randomValue = 0.999999;
const lost = await client.start('1.00');
assert.equal(lost.round.status, 'settled');
assert.equal(lost.round.resultStatus, 'lost');
assert.equal(lost.round.payoutMinor, '0');
assert.equal(lost.balance, '9999.40');
passed('The retained evaluator also returns a terminal losing virtual board',
  {payoutMinor: lost.round.payoutMinor, balance: lost.balance});

// Prove the active account gateway refuses a valid action before any outbound account transport.
let identityReads = 0, financialCalls = 0;
const fixtureGuard = 'b'.repeat(64);
const accountGateway = createGateway({accountGames, games: [], accountTransport: 'protected-readonly',
  previous: {async fetch(request) {
    assert.equal(request.method, 'GET');
    assert.equal(new URL(request.url).pathname, '/api/machine-session');
    identityReads++;
    return Response.json({authenticated: true, currency: 'ETB', balance: '123.45', sessionId: fixtureGuard});
  }}, fetchImpl: async () => {financialCalls++; throw Error('FINANCIAL_TRANSPORT_FORBIDDEN');}});
const refusal = await accountGateway(new Request('https://popx-fixture.invalid/independent74/account-api/action',
  {method: 'POST', headers: {'content-type': 'application/json', origin: 'https://popx-fixture.invalid',
    cookie: 'sw_session=synthetic-local-fixture', 'x-independent74-session': fixtureGuard},
  body: JSON.stringify({...startBody, request_id: uuid()})}), {}, {});
const refused = await refusal.json();
assert.equal(refusal.status, 503);
assert.equal(refused.error.code, 'GAME_RELEASE_NOT_READY');
assert.equal(financialCalls, 0);
assert.equal(identityReads, 1);
passed('Existing account gateway fails closed before financial transport',
  {status: refusal.status, code: refused.error.code, identityReads, financialCalls});

// Render only the retained pure markup function, never a live page or a placeholder release.
const sandbox = vm.createContext({console, URL, TextEncoder, TextDecoder});
const linked = new Map();
async function sourceModule(name) {
  if (linked.has(name)) return linked.get(name);
  assert(assets[name]?.body, 'Missing retained asset ' + name);
  const module = new vm.SourceTextModule(assets[name].body, {context: sandbox, identifier: name});
  linked.set(name, module);
  await module.link((specifier, referrer) => sourceModule(
    new URL(specifier, 'https://popx-fixture.invalid' + referrer.identifier).pathname));
  return module;
}
const renderer = await sourceModule('/machine74-renderer.mjs');
await renderer.evaluate();
const markup = renderer.namespace.machineMarkup(demoGame, started.round, {});
assert.equal((markup.match(/class="m74-cascade-cell/g) ?? []).length, 30);
assert(markup.includes('data-rows="5" data-columns="6"'));
assert(markup.includes('m74-cascade-orb'));
passed('Retained authored renderer generates thirty cascade cells from the actual receipt',
  {cells: 30, art: 'Authored inline SVG/orb symbols; not the current official candy asset pack', browserVisualParityTested: false});
assert.equal(forbiddenNetworkCalls, 0);
assert.equal(unexpectedLegacyCalls, 0);

const selectedAssets = ['/machines74.html', '/machine74-api.mjs', '/machine74-controller.mjs',
  '/machine74-renderer.mjs', '/machine74-renderer.css', '/fruit-art.mjs', '/machine74-audio.mjs'];
const report = {
  schema: 1, auditedAt: new Date().toISOString(), status: 'INCOMPLETE_EXISTING_COMPONENTS_FOUND',
  queue: {game: 'PopX', executionOrdinal: 2, next: 'Mine Island2', markedDone: false},
  baseline: {file: path.basename(baselineFile), identity: baseline.baseline}, sourcePins,
  restoredRoute: {path: '/zplay-restored/20261117/popx/', handler: 'restoration-router.mjs: installRestoration/staticResponse',
    entry: 'zplay-restoration-entry-r1.mjs', asset: restorationAssets['/zplay-restored/20261117/popx/'],
    methods: ['GET', 'HEAD'], execution: 'Hash-verified KV HTML only; no financial or game evaluator call in this handler'},
  existingModel: {gameId, reservedNewGameId: 'zplay72_popx_v1', modelVersion: demoGame.version,
    family: demoGame.family, mechanic: demoGame.crashMechanic, rows: demoGame.rows, columns: demoGame.cols,
    minMatch: demoGame.minMatch, cascadeMs: demoGame.cascadeMs, multipliersBps: demoGame.multipliersBps,
    sharedSessionImplemented: demoGame.cascadeRules.sharedSessionImplemented,
    accountAccepting: accountGame.accepting, demoAccepting: demoGame.accepting,
    probabilityProvenance: 'Existing independently authored operator schedule; no provider private odds claim'},
  transport: {frontend: '/independent74/machines74.html?mode=demo#' + gameId,
    client: '/independent74/machine74-api.mjs: MachineAccountClient(mode=demo)',
    publicDemoPrefix: '/independent74/demo-api/', internalDemoPrefix: '/independent74-demo-internal/',
    demoBinding: 'Existing LOCAL_DEMO_WALLETS binding; this audit supplies an in-memory test double',
    demoHandler: 'independent74-demo-r17.mjs: handleDemo74Request',
    accountPrefix: '/independent74/account-api/', accountTransport: 'protected-readonly',
    dormantLibraryTransport: '/v2/independent74/ via existing NATIVE_ENGINE_ORIGIN; not enabled by the current entry'},
  retainedPresentationAssets: selectedAssets.map(name => ({name, bytes: Buffer.byteLength(assets[name].body),
    sha256: digest(assets[name].body), embeddedIn: 'independent74-connected-assets-r18.mjs + independent74-assets-r17.mjs'})),
  checks, transportLog,
  isolation: {networkCalls: forbiddenNetworkCalls, unexpectedLegacyCalls, financialCalls,
    productionWalletMutations: 0, browserCalls: 0, officialDemoTaps: 0, productionSourceChanged: false},
  decision: 'Reuse the existing evaluator/client/receipt components as audited source material. Do not enable or relabel this single-player demo as the requested complete PopX.',
  missingContract: [
    'A server-owned shared round identity, phase/schedule, board-event stream and reconnect cursor; current rounds start per player and precompute a private single-player sequence.',
    'Two independently identified bet tickets in one shared round, including accepted/queued/cancel/collect states and per-ticket idempotency; the current ledger permits only one active round.',
    'Server-authoritative auto-cashout conditions and deadline behavior per ticket; current start options do not define this control.',
    'Installation into the existing ETB account/ledger transport with per-game limits, liability reservation, settlement/history/recovery and immutable model identity. The reserved zplay72_popx_v1 identity is not the retained ind74_official_popx identity; its mapping requires explicit implementation. The current entry remains protected-readonly.',
    'A dedicated native PopX renderer and current public asset/audio manifest. Existing renderer is a shared authored SVG/orb board. Its retained HTML contains Play Demo, which the controller hides in normal account mode and shows in demo/QA mode; it is not the requested dedicated Play Now-only view.',
    'Separate official-control and live release acceptance evidence. Saved current screenshots are reference evidence only; these isolated checks do not establish provider parity or DONE.',
  ],
};
await fs.mkdir(path.dirname(outputFile), {recursive: true});
await fs.writeFile(outputFile, JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify({checks: checks.length, allPassed: true, outputFile,
  sourceModulesVerified: sourcePins.length, forbiddenNetworkCalls, financialCalls}, null, 2));
