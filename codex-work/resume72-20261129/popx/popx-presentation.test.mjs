import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { createBrowserFixture, FIXTURE_ORIGIN, FIXTURE_MODEL } from './browser-fixture-state.mjs';
import { cascadeMotion, fitPopXBoard, fitPopXSymbol, ticketButton, autoplayCost } from './popx-presentation.mjs';
import { drawNativeSprite, loadPopXMedia } from './popx-media.mjs';
import { PopXRenderer } from './popx-renderer.mjs';
import { PopXAudio } from './popx-audio.mjs';
import { renderPopXPage } from './popx-page.mjs';

const art = JSON.parse(await readFile(new URL('./native-art.json', import.meta.url), 'utf8'));
function fakeCanvas() {
  const calls = [], stack = [];
  const context = { globalAlpha: 1, calls, stack,
    save() { stack.push(this.globalAlpha); }, restore() { assert.ok(stack.length, 'balanced canvas restore'); this.globalAlpha = stack.pop(); },
    setTransform() {}, clearRect() {}, translate() {}, scale() {}, rotate(value) { calls.push({ rotate: value }); }, beginPath() {}, rect() {}, clip() {},
    drawImage(image, ...coordinates) { calls.push({ asset: image.name, coordinates }); },
  };
  return { style: {}, getContext: () => context, context };
}
const media = { manifest: art, images: new Map(art.assets.filter(asset => asset.kind === 'image' && asset.width).map(asset => [asset.name, { name: asset.name, naturalWidth: asset.width, naturalHeight: asset.height }])) };

test('current native role map has nine distinct ordinary symbols and two explicit coin skins', () => {
  const ordinary = Object.values(art.symbols).filter(item => item.role === 'ordinary');
  assert.equal(ordinary.length, 9); assert.equal(new Set(ordinary.map(item => item.sprite)).size, 9);
  assert.deepEqual(ordinary.map(item => item.nativeIndex), [0, 1, 2, 3, 4, 5, 6, 7, 8]);
  assert.equal(art.symbols.popx_multiplier_coin.lowSprite, 'new-board-10.png');
  assert.equal(art.symbols.popx_multiplier_coin.highSprite, 'new-board-9.png');
  assert.equal(art.symbols.popx_multiplier_coin.highAtBps, 500000);
  assert.equal(art.symbols.popx_cherry, undefined, 'the incompatible legacy eleven ordinary groups are not silently assigned coin art');
  assert.equal(art.layout.grid.x, 1016 * .041); assert.equal(art.layout.grid.h, 860 * (1 - .119 - .148));
});

test('native sprite trimming/rotation preserves full source-size coordinates', () => {
  const canvas = fakeCanvas();
  drawNativeSprite(canvas.context, media, 'logo-Crown', 10, 20, 71, 64);
  const call = canvas.context.calls.find(item => item.asset);
  assert.equal(call.asset, 'spines-logo-logo.png'); assert.deepEqual(call.coordinates.slice(0, 4), [445, 149, 54, 69]);
  assert.ok(canvas.context.calls.some(item => item.rotate === -Math.PI / 2)); assert.equal(canvas.context.stack.length, 0);
});

test('symbol fit uses native PNG padding compensation with a separate coin role scale', () => {
  const cellWidth = 476 * (1 - .041 - .042) / 6, cellHeight = 403 * (1 - .119 - .148) / 5;
  const ordinary = fitPopXSymbol({ cellWidth, cellHeight, sourceWidth: 142, sourceHeight: 131 });
  const pad = Math.min(cellWidth, cellHeight) * .04;
  const expected = Math.min(cellWidth * .88 - 2 * pad, cellHeight - 2 * pad) / 142 * 1.35;
  assert.equal(ordinary.scale, expected);
  assert.ok(85 * ordinary.scale > 43 && 85 * ordinary.scale < 45, 'the actual85px cube surface approaches the native43px extent');
  const coin = fitPopXSymbol({ cellWidth, cellHeight, sourceWidth: 142, sourceHeight: 131, roleScale: 1.2 });
  assert.ok(Math.abs(coin.width - ordinary.width * 1.2) < 1e-9);
  assert.ok(Math.abs(ordinary.width / ordinary.height - 142 / 131) < 1e-12);
  assert.throws(() => fitPopXSymbol({ cellWidth: 0, cellHeight, sourceWidth: 142, sourceHeight: 131 }), { code: 'POPX_SYMBOL_LAYOUT' });
});

test('native phone overscan and desktop margin box reproduce measured board and decoration coordinates', () => {
  const design = { designWidth: art.layout.design.w, designHeight: art.layout.design.h, frameHeight: art.layout.frame.h, frameTop: art.layout.frame.y };
  const close = (actual, expected, label) => assert.ok(Math.abs(actual - expected) < .03, `${label}: ${actual} vs ${expected}`);
  // Current official bounding boxes have browser subpixel rounding. The board
  // origin excludes decoration headroom; symbol clipping shares that origin.
  const phone = fitPopXBoard({ width: 390, height: 523.015625, ...design });
  close(phone.width, 413.390625, 'phone width'); close(phone.x, -11.6875, 'phone bleed');
  close(75.984375 + phone.y + art.layout.frame.y * phone.scale, 166.53125, 'phone board top');
  close(art.layout.frame.h * phone.scale, 349.90625, 'phone board height');
  const desktop = fitPopXBoard({ width: 912, height: 510.8125, ...design });
  close(desktop.width, 475.734375, 'desktop width'); close(desktop.x, 218.125, 'desktop left');
  close(106 + desktop.y + art.layout.frame.y * desktop.scale, 198.109375, 'desktop board top');
  close(art.layout.frame.h * desktop.scale, 402.6875, 'desktop board height');
  const ratio = 1016 / 836, [left, right] = art.layout.back;
  assert.equal(art.layout.frame.y, 100 * ratio);
  close(left.x, 62 * ratio, 'pomegranate left'); close(left.y - art.layout.frame.y, -12 * ratio, 'pomegranate top');
  close(left.w, 127 * .95 * ratio, 'pomegranate native scale');
  close(1016 - right.x - right.w, 15 * ratio, 'multiplier right inset'); close(right.y - art.layout.frame.y, -85 * ratio, 'multiplier top');
  assert.throws(() => fitPopXBoard({ width: 912, height: 16, ...design }), { code: 'POPX_BOARD_LAYOUT' });
});

test('accepted tickets keep Bet Accepted until their actual cancel or cashout window opens', () => {
  const panel = { status: 'idle', pending: null, ticket: { status: 'queued', stake: '1.00', allowed_actions: [], cashout_amount: null }, controls: { cancel: false, cashout: false } };
  assert.deepEqual(ticketButton(panel), { label: 'Bet Accepted', amount: 'ETB 1.00', action: null, disabled: true });
  panel.ticket.status = 'active'; panel.ticket.cashout_amount = '1.25';
  assert.equal(ticketButton(panel).label, 'Bet Accepted'); assert.equal(ticketButton(panel).action, null);
  panel.ticket.allowed_actions = ['cashout']; panel.controls.cashout = true;
  assert.deepEqual(ticketButton(panel), { label: 'Cash out', amount: 'ETB 1.25', action: 'cashout', disabled: false });
  panel.ticket.status = 'queued'; panel.ticket.allowed_actions = ['cancel']; panel.controls.cancel = true;
  assert.equal(ticketButton(panel).label, 'Cancel'); assert.equal(ticketButton(panel).disabled, false);
});

test('AUTO choice costs use exact minor units without treating infinity as a charge', () => {
  assert.equal(autoplayCost('0.10', 10), '1.00');
  assert.equal(autoplayCost('0.10', 25), '2.50');
  assert.equal(autoplayCost('1.23', 50), '61.50');
  assert.equal(autoplayCost('9999999999999.99', 50), '499999999999999.50');
  assert.equal(autoplayCost('0.10', null), '--');
  assert.throws(() => autoplayCost('0.1', 10), { code: 'POPX_INVALID_MONEY' });
  assert.throws(() => autoplayCost('1.00', 100), { code: 'POPX_AUTOPLAY_SETTINGS' });
});

test('cascade animation accepts only complete server movement and preserves explicit coin values', () => {
  const fixture = createBrowserFixture({ origin: FIXTURE_ORIGIN }); fixture.running(); const before = fixture.snapshot().round; fixture.cascade(); const after = fixture.snapshot().round;
  const motion = cascadeMotion(before, after);
  assert.equal(motion.removed.length, 6); assert.equal(motion.moves.length, 24); assert.equal(motion.spawned.length, 6);
  assert.equal(motion.moves.find(move => move.from.row === 0 && move.from.col === 1).coin_value, 600000);
  const changed = structuredClone(after); changed.coin_values[1][1] = 50000;
  assert.throws(() => cascadeMotion(before, changed), { code: 'POPX_CASCADE_COIN_CHANGED' });
  const duplicated = structuredClone(after); duplicated.transition.survivorMoves[1].to = duplicated.transition.survivorMoves[0].to;
  assert.throws(() => cascadeMotion(before, duplicated), { code: 'POPX_CASCADE_MOVE' });
  const missing = structuredClone(after); missing.transition.survivorMoves.pop();
  assert.throws(() => cascadeMotion(before, missing), { code: 'POPX_CASCADE_INCOMPLETE' });
});

test('renderer paints distinct native coin skins from validated values and never invents missing values', () => {
  const errors = [], canvas = fakeCanvas();
  const renderer = new PopXRenderer(canvas, { media, model: FIXTURE_MODEL, reducedMotion: true, onError: error => errors.push(error.code) });
  renderer.resize(390, 515, 1); const fixture = createBrowserFixture({ origin: FIXTURE_ORIGIN }); renderer.setSnapshot(fixture.snapshot());
  assert.ok(canvas.context.calls.some(call => call.asset === 'new-board-9.png')); assert.ok(canvas.context.calls.some(call => call.asset === 'new-board-10.png'));
  assert.equal(errors.length, 0); assert.equal(canvas.context.stack.length, 0);
  const broken = fixture.snapshot(); broken.revision++; broken.round.version++; broken.bet_window.version++; broken.round.coin_values[0][0] = null;
  renderer.setSnapshot(broken); assert.ok(errors.includes('POPX_COIN_VALUE_REQUIRED')); assert.equal(canvas.context.stack.length, 0);
});

test('renderer accepts absent rounds and resets stale session board state without using old revisions', () => {
  const errors = [], canvas = fakeCanvas();
  const renderer = new PopXRenderer(canvas, { media, model: FIXTURE_MODEL, reducedMotion: true, onError: error => errors.push(error.code) });
  renderer.resize(390, 515, 1);
  const fixture = createBrowserFixture({ origin: FIXTURE_ORIGIN });
  const initial = fixture.snapshot();
  renderer.setSnapshot(initial);
  const noRound = structuredClone(initial);
  noRound.revision += 1;
  noRound.round = null;
  noRound.bet_window = null;
  noRound.tickets = [];
  renderer.setSnapshot(noRound);
  assert.equal(renderer.snapshot.round, null, 'an authenticated account can have no active round');
  const sameSessionRound = structuredClone(initial);
  sameSessionRound.revision = noRound.revision + 1;
  renderer.setSnapshot(sameSessionRound);
  assert.equal(renderer.snapshot.round.round_id, initial.round.round_id, 'a round can appear after an empty snapshot');
  renderer.boardCache = { key: 'old-account-board', canvas: {}, x: 0, y: 0 };
  const differentSession = structuredClone(initial);
  differentSession.account_scope = 'e'.repeat(64);
  differentSession.sessionId = 'f'.repeat(64);
  differentSession.revision = 0;
  differentSession.round = null;
  differentSession.bet_window = null;
  differentSession.tickets = [];
  renderer.setSnapshot(differentSession);
  assert.equal(renderer.snapshot.sessionId, differentSession.sessionId);
  assert.equal(renderer.snapshot.revision, 0, 'new session revisions need not exceed the old session');
  assert.equal(renderer.boardCache, null, 'the old Player board cannot be reused');
  assert.deepEqual(errors, []);
  assert.equal(canvas.context.stack.length, 0);
  renderer.dispose();
});

test('footer holds native full liquid and reflections without a fabricated wall-clock drain', () => {
  let now = 0;
  const canvas = fakeCanvas(), renderer = new PopXRenderer(canvas, { media, model: FIXTURE_MODEL, clock: () => now, reducedMotion: false });
  renderer.resize(912, 511, 1);
  const fixture = createBrowserFixture({ origin: FIXTURE_ORIGIN }); fixture.running();
  renderer.setSnapshot(fixture.snapshot());
  const liquid = art.sprites['ui-Popx_UI-Loader_Liqued_00'], reflection = art.sprites['ui-Reflections'];
  const painted = sprite => canvas.context.calls.some(call => call.asset === sprite.asset && call.coordinates.slice(0, 4).every((value, index) => value === [sprite.frame.x, sprite.frame.y, sprite.frame.w, sprite.frame.h][index]));
  assert.ok(painted(liquid)); assert.ok(painted(reflection));
  for (const time of [500, 1833, 60000]) {
    now = time; canvas.context.calls.length = 0; renderer.render();
    assert.ok(painted(liquid), 'the full default persists until a real window is supplied');
    assert.ok(painted(reflection)); assert.equal(renderer.frame, 0, 'no idle modulo animation is scheduled');
  }
  assert.equal(art.layout.footerSequence.mode, 'once'); assert.equal(art.layout.footerSequence.state, 'hold-full-until-explicit-server-window');
  assert.equal(canvas.context.stack.length, 0);
});

test('ready waits for decoded native images; bad hashes fail before image use', async () => {
  const bytes = new Uint8Array([1, 2, 3]), hash = createHash('sha256').update(bytes).digest('hex');
  const manifest = { schema: 'zplay/popx-native-art/v1', assets: [{ name: 'native.png', file: 'native.png', kind: 'image', bytes: 3, sha256: hash, width: 10, height: 10 }] };
  let decoded, ready = false; const decode = new Promise(resolve => { decoded = resolve; });
  const request = loadPopXMedia(manifest, { baseURL: FIXTURE_ORIGIN + '/assets/', fetcher: async () => new Response(bytes), imageFactory: () => ({ naturalWidth: 10, naturalHeight: 10, decode: () => decode }) }).then(value => { ready = true; return value; });
  await new Promise(resolve => setTimeout(resolve, 5)); assert.equal(ready, false); decoded(); const loaded = await request; assert.equal(ready, true); loaded.dispose();
  const changed = structuredClone(manifest); changed.assets[0].sha256 = '0'.repeat(64);
  await assert.rejects(loadPopXMedia(changed, { baseURL: FIXTURE_ORIGIN + '/assets/', fetcher: async () => new Response(bytes) }), { code: 'POPX_ART_HASH' });
});

test('PopX effects use native samples and cannot queue an old cue while audio is suspended', () => {
  const audio = new PopXAudio({ manifest: { audio: { tap: { asset: 'tap.mp3', gain: .4 } } }, bytes: new Map() });
  let sources = 0;
  audio.context = { state: 'suspended', currentTime: 0, createBufferSource() { sources++; throw Error('must not schedule'); } };
  audio.samples.set('tap', { duration: 1 }); assert.equal(audio.cue('tap'), false); assert.equal(sources, 0);
  audio.context.state = 'running'; audio.setSuspended(true); assert.equal(audio.cue('tap'), false); assert.equal(sources, 0);
  audio.setEffectsEnabled(false); assert.equal(audio.cue('tap'), false);
});

test('internal page generation refuses production origin and safely embeds public configuration', () => {
  const host = { model: FIXTURE_MODEL, assetBaseURL: FIXTURE_ORIGIN + '/codex-work/resume72-20261129/popx/', endpoints: { statePath: '/fixture/state', actionPath: '/fixture/action' }, rules: ['</script><script>unsafe</script>'] };
  const html = renderPopXPage({ host, fixture: true });
  assert.ok(html.includes('INTERNAL FIXTURE · VIRTUAL BALANCE')); assert.ok(!html.includes('<script>unsafe'));
  assert.throws(() => renderPopXPage({ host: { ...host, assetBaseURL: 'https://example.com/popx/' }, fixture: true }), /POPX_FIXTURE_REQUIRES_INVALID_ORIGIN/);
});
