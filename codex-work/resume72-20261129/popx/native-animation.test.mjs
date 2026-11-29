import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import {
  compileNativeAnimation, evaluateNativePose, nativeBezierValue, parseNativeAnimationAtlas,
  createNativePoseRenderer, NativeAnimationPlayer, nativeReceiptEventKey,
  planNativeCashoutWindow, nativeFooterIdle, nativeSymbolAnimationSpecs, nativeAttachmentPlacement,
} from './native-animation.mjs';

const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const read = name => readFile(new URL(name, import.meta.url));
const collection = JSON.parse(await read('asset-collection.json'));
const delta = JSON.parse(await read('animation-assets/manifest.json'));
const allAssets = [...collection.assets, ...delta.assets];
const stems = {
  symbols: 'spines-popx-symbols-the-sugar-x', footer: 'spines-loader-popx_ui', logo: 'spines-logo-logo',
  multiplier: 'spines-multiplier-multiplier', pomegranate: 'spines-popx-pomegranate-the-sugar-x', roundLoader: 'spines-roundloader-loader',
};

export async function loadPinnedAnimationRigs() {
  const rigs = {}, verified = new Map();
  async function verify(pin) {
    assert.ok(pin && pin.status === 200, 'expected a pinned successful public asset');
    if (!verified.has(pin.file)) {
      const bytes = await read(pin.file);
      assert.equal(bytes.length, pin.bytes, pin.file + ' length'); assert.equal(hash(bytes), pin.sha256, pin.file + ' SHA256');
      verified.set(pin.file, bytes);
    }
    return verified.get(pin.file);
  }
  for (const [id, stem] of Object.entries(stems)) {
    const jsonPin = allAssets.find(pin => pin.file === 'assets/' + stem + '.json');
    const atlasPin = allAssets.find(pin => pin.file === 'assets/' + stem + '.atlas');
    const json = JSON.parse(await verify(jsonPin)), atlas = (await verify(atlasPin)).toString();
    const lines = atlas.split(/\r?\n/), pages = {};
    for (let index = 0; index < lines.length; index++) if (lines[index].trim().endsWith('.png') && lines[index + 1]?.trim().startsWith('size:')) {
      const page = lines[index].trim(), url = new URL(page, atlasPin.url);
      const pin = allAssets.find(pin => { const source = new URL(pin.url); return source.origin === url.origin && source.pathname === url.pathname; });
      if (!pin) continue; // Audit must report unavailable pages, never alias them.
      await verify(pin);
      pages[page] = { asset: pin.file, width: pin.image?.width ?? pin.width, height: pin.image?.height ?? pin.height };
    }
    rigs[id] = compileNativeAnimation({ id, skeleton: json, atlas, pages });
  }
  return { rigs, verified };
}
const { rigs, verified } = await loadPinnedAnimationRigs();
const close = (a, b, epsilon = 1e-6) => assert.ok(Math.abs(a - b) < epsilon, `${a} != ${b}`);
const code = expected => error => error?.code === expected;
const atlas = 'page.png\nsize:32,32\nfilter:Linear,Linear\nshape\nbounds:2,4,8,6\noffsets:1,2,10,10\nrotate:90\n';
function smallRig(change = data => data) {
  const data = { skeleton: { spine: '4.2.43' }, bones: [{ name: 'root', x: 10, y: 20 }, { name: 'child', parent: 'root', x: 5, rotation: 90 }],
    slots: [{ name: 's', bone: 'child', attachment: 'shape' }], skins: [{ name: 'default', attachments: { s: { shape: { width: 10, height: 10 } } } }],
    animations: { move: { bones: { root: { translate: [{}, { time: 2, x: 4, y: 6 }] } } } } };
  return compileNativeAnimation({ id: 'small', skeleton: change(data), atlas, pages: { 'page.png': { asset: 'page', width: 32, height: 32 } } });
}

test('all six native sets and the fifteen newly collected pages verify their exact pins', () => {
  assert.equal(delta.assets.length, 15); assert.equal(delta.totalBytes, 1813556);
  assert.equal(rigs.pomegranate.coverage.pages.length, 15);
  assert.ok(rigs.pomegranate.coverage.pages.every(page => page.asset?.startsWith('animation-assets/')));
  assert.equal(verified.size, 36); // Six JSON/atlas pairs plus24 distinct atlas PNG pages.
});

test('4.2 Bezier interpolation uses authored absolute handles and preserves overshoot', () => {
  close(nativeBezierValue(4, 2, 3, 6, 11, [3, 3, 5, 11]), 7);
  close(nativeBezierValue(0.5, 0, 0, 1, 0, [0.25, 2, 0.75, 2]), 1.5);
  assert.throws(() => nativeBezierValue(0.5, 0, 0, 1, 1, [2, 0, 3, 1]), code('NATIVE_NONMONOTONIC_TIME_CURVE'));
});

test('native atlas rotation and trimming preserve the original texture canvas', () => {
  const parsed = parseNativeAnimationAtlas(atlas, { 'page.png': 'page' }).regions.get('shape');
  assert.deepEqual(parsed.frame, { x: 2, y: 4, w: 6, h: 8 });
  assert.deepEqual(parsed.sourceSize, { w: 10, h: 10 });
  assert.deepEqual(parsed.spriteSourceSize, { x: 1, y: 2, w: 8, h: 6 });
  assert.equal(parsed.rotation, 90);
  assert.throws(() => parseNativeAnimationAtlas(atlas.replace('2,4,8,6', '30,30,8,6')), code('NATIVE_ATLAS_PAGE_BOUNDS'));
});

test('hierarchy, native setup offsets and linear translation reach the expected world vertices', () => {
  const pose = evaluateNativePose(smallRig(), { animation: 'move', timeSeconds: 1 });
  const expected = [22, 18, 22, 28, 12, 28, 12, 18];
  pose.commands[0].vertices.forEach((value, index) => close(value, expected[index]));
  assert.deepEqual(pose.commands[0].uvs, [0, 1, 1, 1, 1, 0, 0, 0]);
});

test('mesh deformation honors sparse offsets and weighted bone influences', () => {
  const rig = smallRig(data => {
    data.bones = [{ name: 'root' }, { name: 'child', parent: 'root', x: 10 }];
    data.slots[0].bone = 'root';
    data.skins[0].attachments.s.shape = { type: 'mesh', width: 10, height: 10, uvs: [0, 0, 1, 0, 0, 1], triangles: [0, 1, 2],
      vertices: [2, 0, 0, 0, 0.5, 1, 0, 0, 0.5, 1, 0, 10, 0, 1, 1, 0, 0, 10, 1] };
    data.animations = { deform: { attachments: { default: { s: { shape: { deform: [{}, { time: 1, offset: 2, vertices: [4, 2] }] } } } } } };
    return data;
  });
  const pose = evaluateNativePose(rig, { animation: 'deform', timeSeconds: 0.5 });
  close(pose.commands[0].vertices[0], 6); close(pose.commands[0].vertices[1], 0.5);
  pose.commands[0].vertices.slice(2).forEach((value, index) => close(value, [10, 0, 0, 10][index]));
});

test('slot attachment keys, native RGBA curves, draw order and clip end are respected', () => {
  const rig = smallRig(data => {
    data.bones = [{ name: 'root' }]; data.slots = [{ name: 'mask', bone: 'root', attachment: 'mask' }, { name: 'a', bone: 'root', attachment: 'shape' }, { name: 'b', bone: 'root', attachment: 'shape' }];
    data.skins[0].attachments = { mask: { mask: { type: 'clipping', end: 'a', vertexCount: 3, vertices: [0, 0, 10, 0, 0, 10] } }, a: { shape: { width: 10, height: 10 } }, b: { shape: { width: 10, height: 10 } } };
    data.animations = { clipped: { slots: { a: { rgba: [{ color: 'ffffff00' }, { time: 1, color: 'ffffffff' }] }, b: { attachment: [{ name: 'shape' }, { time: 2 }] } } }, reordered: { drawOrder: [{ offsets: [{ slot: 'a', offset: 1 }] }] } };
    return data;
  });
  const pose = evaluateNativePose(rig, { animation: 'clipped', timeSeconds: 0.5 });
  assert.deepEqual(pose.commands.map(command => command.slot), ['a', 'b']);
  pose.commands[0].clip.vertices.forEach((value, index) => close(value, [0, 0, 10, 0, 0, 10][index])); assert.equal(pose.commands[1].clip, null);
  close(pose.commands[0].color[3], 0.5);
  assert.deepEqual(evaluateNativePose(rig, { animation: 'clipped', timeSeconds: 2 }).commands.map(command => command.slot), ['a']);
  assert.deepEqual(evaluateNativePose(rig, { animation: 'reordered' }).commands.map(command => command.slot), ['b', 'a']);
});

test('reachable animation audit distinguishes unused missing declarations from real gaps', () => {
  assert.equal(rigs.symbols.coverage.rawMissingDeclarations.length, 15);
  assert.equal(rigs.symbols.coverage.supportedClips.length, 31);
  assert.ok(rigs.symbols.coverage.supportedClips.includes('Cube_Pulse'));
  assert.ok(rigs.symbols.coverage.unsupportedClips.includes('Cube_Explosion'));
  const missing = rigs.symbols.coverage.clips.find(clip => clip.animation === 'Cube_Explosion').missing.map(item => item.region);
  assert.ok(missing.includes('swirl-effect_00019')); assert.ok(!missing.includes('splashes_00005'));
  assert.throws(() => evaluateNativePose(rigs.symbols, { animation: 'Cube_Explosion', timeSeconds: 0 }), code('NATIVE_ANIMATION_INCOMPLETE'));
  assert.throws(() => evaluateNativePose(rigs.symbols, { animation: 'Cube_Explosion', timeSeconds: 0.06, requireComplete: false }), code('NATIVE_REGION_MISSING'));
});

test('the current fifty-nine covered native clips evaluate deterministic finite poses', () => {
  let clips = 0, poses = 0;
  for (const rig of Object.values(rigs)) for (const name of rig.coverage.supportedClips) {
    const duration = rig.animations.get(name).duration; clips++;
    for (const fraction of [0, 0.23, 0.51, 0.79, 1]) {
      const pose = evaluateNativePose(rig, { animation: name, timeSeconds: duration * fraction }); poses++;
      assert.ok(pose.bones.flat().every(Number.isFinite), `${rig.id}/${name}`);
      assert.ok(pose.commands.every(command => command.vertices.every(Number.isFinite) && command.region.asset), `${rig.id}/${name}`);
      assert.deepEqual(evaluateNativePose(rig, { animation: name, timeSeconds: duration * fraction }), pose);
    }
  }
  assert.equal(clips, 59); assert.equal(poses, 295);
  const shoot = rigs.pomegranate.coverage.clips.find(clip => clip.animation === 'Small_Pomegranate_Shoot');
  assert.equal(shoot.supported, false); assert.equal(shoot.unsupportedTracks.filter(item => item.code === 'NONMONOTONIC_BEZIER_TIME_HANDLES').length, 4);
  const early = evaluateNativePose(rigs.symbols, { animation: 'Cube_Pulse', timeSeconds: 0 });
  const pulsing = evaluateNativePose(rigs.symbols, { animation: 'Cube_Pulse', timeSeconds: 0.2333 });
  assert.notDeepEqual(early.commands.find(command => command.slot === 'cube').vertices, pulsing.commands.find(command => command.slot === 'cube').vertices);
});

test('native round-loader and reverse multiplier sequences select exact atlas frames', () => {
  const at = timeSeconds => evaluateNativePose(rigs.roundLoader, { animation: 'Loader', timeSeconds }).commands[0].region.name;
  assert.equal(at(0), 'Loader_00000'); assert.equal(at(0.1112), 'Loader_00002'); assert.equal(at(10), 'Loader_00090');
  const reverse = evaluateNativePose(rigs.multiplier, { animation: 'Red_Reverse', timeSeconds: 0 });
  assert.ok(reverse.commands.length > 0); assert.equal(reverse.completeAnimationCoverage, true);
});

test('all eleven source-supported symbol tiers use stable primary-art pivots and exact clip names', () => {
  for (const spec of Object.values(nativeSymbolAnimationSpecs)) {
    const placement = nativeAttachmentPlacement(rigs.symbols, spec);
    assert.ok(placement.bounds.width > 0 && placement.bounds.height > 0);
    const transform = placement.transformTo(100, 200, 0.5);
    close(transform[0] * placement.pivot.x + transform[4], 100);
    close(transform[3] * placement.pivot.y + transform[5], 200);
    for (const clip of [spec.drop, spec.bounce, spec.pulse].filter(Boolean)) assert.ok(rigs.symbols.coverage.supportedClips.includes(clip));
    assert.equal(placement.reference.animation, spec.bounce);
    for (const animation of [spec.drop, spec.bounce, spec.pulse].filter(Boolean)) for (const timeSeconds of [0, rigs.symbols.animations.get(animation).duration]) {
      const pose = evaluateNativePose(rigs.symbols, { animation, timeSeconds });
      const command = pose.commands.find(c => c.slot === spec.slot && c.attachment === spec.attachment) ?? pose.commands.find(c => c.attachment === spec.attachment);
      const xs = command.vertices.filter((_, i) => i % 2 === 0), ys = command.vertices.filter((_, i) => i % 2 === 1);
      const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
      assert.ok(Math.abs(cx - placement.pivot.x) < 4 && Math.abs(cy - placement.pivot.y) < 4, `${spec.drop}: neutral pivot must not leave the cell`);
    }
  }
  close(nativeAttachmentPlacement(rigs.symbols, nativeSymbolAnimationSpecs.popx_cube).bounds.width, 85);
  close(nativeAttachmentPlacement(rigs.symbols, nativeSymbolAnimationSpecs.popx_cube).pivot.x, 271.05);
});

test('explicit observed import policy reconciles actual sequences and null attachments while raw audit stays strict', () => {
  const reconciled = {};
  for (const [id, raw] of Object.entries(rigs)) reconciled[id] = compileNativeAnimation({ id, skeleton: raw.data, atlas: raw.atlas, importPolicy: 'observed-popx-20261129', profile: id });
  assert.equal(rigs.footer.data.skins[0].attachments.New_loader_liqued['Popx_UI-Loader_Liqued_'].sequence.count, 60);
  assert.equal(reconciled.footer.data.skins[0].attachments.New_loader_liqued['Popx_UI-Loader_Liqued_'].sequence.count, 56);
  assert.deepEqual(reconciled.symbols.data.skins[0].attachments.candy_effect_p1['Dark Blue Solid 5 Comp 1_'].sequence, { count: 17, start: 1, digits: 5, setup: 4 });
  assert.equal(reconciled.footer.data.skins[0].attachments.Particles.particles_.sequence.start, 1);
  assert.equal(reconciled.footer.data.skins[0].attachments.Particles.particles_.sequence.count, 45);
  const count = Object.values(reconciled).reduce((n, rig) => n + rig.coverage.supportedClips.length, 0);
  assert.equal(count, 78);
  for (const [id, rig] of Object.entries(reconciled)) for (const name of rig.coverage.supportedClips) if (!rigs[id].coverage.supportedClips.includes(name)) {
    const duration = rig.animations.get(name).duration;
    for (const fraction of [0, 0.23, 0.51, 0.79, 1]) assert.ok(evaluateNativePose(rig, { animation: name, timeSeconds: duration * fraction }).commands.every(c => c.vertices.every(Number.isFinite)));
  }
  assert.equal(evaluateNativePose(reconciled.footer, { animation: 'Loader_Frame', timeSeconds: 2 }).commands.find(c => c.slot === 'New_loader_liqued').region.name, 'Popx_UI-Loader_Liqued_55');
  assert.ok(reconciled.symbols.importReport.changes.some(c => c.kind === 'null-static-attachment' && c.missingRegion === 'swirl-effect_00019'));
  assert.throws(() => compileNativeAnimation({ skeleton: rigs.symbols.data, atlas: rigs.symbols.atlas, importPolicy: 'ignore-missing' }), code('NATIVE_IMPORT_POLICY_UNSUPPORTED'));
});

test('native footer idle is an explicit three-layer projection; missing60-frame drain fails closed', () => {
  const pose = nativeFooterIdle(rigs.footer);
  assert.deepEqual(pose.commands.map(command => command.region.name), ['Popx_UI-Loader_Liqued_00', 'Reflections', 'Frame']);
  assert.equal(pose.completeAnimationCoverage, false);
  assert.deepEqual(pose.slotProjection, ['New_loader_liqued', 'Reflections', 'Frame']);
  const full = rigs.footer.coverage.clips.find(clip => clip.animation === 'Loader_Frame');
  assert.equal(full.supported, false); assert.ok(full.missing.some(item => item.region === 'Popx_UI-Loader_Liqued_59'));
  assert.throws(() => new NativeAnimationPlayer(rigs.footer).play({ event: { roundId: 'round', version: 1, eventId: 'window' }, animation: 'Loader_Frame' }), code('NATIVE_ANIMATION_INCOMPLETE'));
});

test('only an explicit running cashout window yields retiming input; generic next-event values do not', () => {
  assert.deepEqual(planNativeCashoutWindow({ phase: 'running', next_event_at: '2099-01-01T00:00:00Z', allowed_actions: ['cashout'] }), { mode: 'idle', reason: 'NO_EXPLICIT_WINDOW', nativeTimeSeconds: 0 });
  const input = { phase: 'running', cashout_window: { opens_at: 1795910400000, closes_at: 1795910405000 }, serverNowMs: 1795910402000 };
  assert.equal(planNativeCashoutWindow(input).remainingMs, 3000);
  assert.equal(planNativeCashoutWindow({ ...input, serverNowMs: input.cashout_window.closes_at }).reason, 'WINDOW_CLOSED');
  assert.throws(() => planNativeCashoutWindow({ ...input, phase: 'ended' }), code('NATIVE_CASHOUT_WINDOW_INVALID'));
  assert.throws(() => planNativeCashoutWindow({ ...input, cashout_window: { opens_at: input.cashout_window.closes_at, closes_at: input.cashout_window.opens_at } }), code('NATIVE_CASHOUT_WINDOW_INVALID'));
  assert.throws(() => planNativeCashoutWindow({ ...input, cashout_window: { ...input.cashout_window, opens_at: '2026-11-29T00:00:00Z' } }), code('NATIVE_CASHOUT_WINDOW_INVALID'));
  assert.throws(() => planNativeCashoutWindow({ ...input, cashout_window: { ...input.cashout_window, inferred: true } }), code('NATIVE_CASHOUT_WINDOW_INVALID'));
});

test('receipt-keyed playback freezes across blur, ignores replay/stale events and rejects identity reuse', () => {
  let clock = 100; const player = new NativeAnimationPlayer(smallRig(), { clock: () => clock });
  const event = { roundId: 'round-a', version: 2, eventId: 'cascade-2', channel: 'cell-0-1' };
  assert.equal(player.play({ event, animation: 'move' }), true); clock = 600;
  const before = player.sample(); close(before.timeSeconds, 0.5);
  player.pause(); clock = 5600; assert.deepEqual(player.sample(), before); player.resume(); clock = 5800; close(player.sample().timeSeconds, 0.7);
  assert.equal(player.play({ event, animation: 'move' }), false); close(player.sample().timeSeconds, 0.7);
  assert.throws(() => player.play({ event, animation: 'move', loop: true }), code('NATIVE_EVENT_REUSED_DIFFERENTLY'));
  assert.equal(player.play({ event: { ...event, version: 1, eventId: 'late' }, animation: 'move' }), false);
  assert.notEqual(nativeReceiptEventKey(event), nativeReceiptEventKey({ ...event, channel: 'cell-0-2' }));
  assert.throws(() => player.sample(1), code('NATIVE_CLOCK_REVERSED'));
});

function fakeContext() {
  const calls = [], context = { calls, globalAlpha: 1, globalCompositeOperation: 'source-over', canvas: { width: 32, height: 32 } };
  for (const name of ['save', 'restore', 'beginPath', 'closePath', 'clip', 'moveTo', 'lineTo', 'translate', 'rotate', 'transform', 'drawImage', 'putImageData']) context[name] = (...args) => calls.push([name, ...args]);
  context.getImageData = (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4).fill(255) });
  return context;
}
test('Canvas renderer uses one affine region draw and performs no draw when an image is missing', () => {
  const pose = evaluateNativePose(smallRig(), { animation: 'move', timeSeconds: 0.5 }), context = fakeContext(), surfaces = [];
  const renderer = createNativePoseRenderer({ images: new Map([['page', { naturalWidth: 32, naturalHeight: 32 }]]), createSurface(width, height) { const c = fakeContext(); const s = { width, height, getContext: () => c }; surfaces.push({ s, c }); return s; } });
  assert.deepEqual(renderer.draw(context, pose), { attachments: 1, triangles: 2 });
  assert.equal(context.calls.filter(call => call[0] === 'drawImage').length, 1);
  assert.ok(surfaces[0].c.calls.some(call => call[0] === 'rotate' && call[1] === -Math.PI / 2));
  renderer.clear(); assert.equal(renderer.cachedPixels, 0);
  const empty = fakeContext();
  assert.throws(() => createNativePoseRenderer({ images: new Map() }).draw(empty, pose), code('NATIVE_IMAGE_MISSING')); assert.equal(empty.calls.length, 0);
});

test('real Canvas region and mesh have full opaque coverage across internal diagonal edges', () => {
  const require = createRequire(import.meta.url);
  let createCanvas;
  try { ({ createCanvas } = require('@napi-rs/canvas')); }
  catch { ({ createCanvas } = require(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES + '/@napi-rs/canvas')); }
  const image = createCanvas(32, 32); image.naturalWidth = 32; image.naturalHeight = 32;
  image.getContext('2d').fillStyle = '#f040d0'; image.getContext('2d').fillRect(0, 0, 32, 32);
  for (const type of ['region', 'mesh']) {
    const attachment = type === 'region' ? { width: 32, height: 32 } : { type: 'mesh', width: 32, height: 32, vertices: [-16, -16, 16, -16, 16, 16, -16, 16], uvs: [0, 1, 1, 1, 1, 0, 0, 0], triangles: [0, 1, 2, 2, 3, 0] };
    const skeleton = { skeleton: { spine: '4.2.43' }, bones: [{ name: 'root', x: 16, y: 16 }], slots: [{ name: 's', bone: 'root', attachment: 'shape' }], skins: [{ name: 'default', attachments: { s: { shape: attachment } } }], animations: { still: {} } };
    const rig = compileNativeAnimation({ skeleton, atlas: 'page.png\nsize:32,32\nshape\nbounds:0,0,32,32\n', pages: { 'page.png': 'page' } });
    const target = createCanvas(32, 32), renderer = createNativePoseRenderer({ images: new Map([['page', image]]), createSurface: createCanvas });
    renderer.draw(target.getContext('2d'), evaluateNativePose(rig, { animation: 'still' }), { transform: [1, 0, 0, -1, 0, 32] });
    const pixels = target.getContext('2d').getImageData(0, 0, 32, 32).data;
    for (let y = 1; y < 31; y++) for (let x = 1; x < 31; x++) assert.equal(pixels[(y * 32 + x) * 4 + 3], 255, `${type} pixel${x},${y} must not contain a triangle seam`);
    assert.equal(renderer.diagnostics.webglMeshDraws, 0, 'local Canvas has no WebGL; this is CPU fallback evidence');
    assert.equal(renderer.diagnostics.cpuMeshDraws, type === 'mesh' ? 1 : 0);
    assert.ok(renderer.cachedPixels <= renderer.diagnostics.maxCachedPixels);
  }
});

test('insufficient WebGL coverage falls back exactly, preserving fractional transforms, alpha, tint, blend and clip', () => {
  const require = createRequire(import.meta.url);
  let createCanvas;
  try { ({ createCanvas } = require('@napi-rs/canvas')); }
  catch { ({ createCanvas } = require(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES + '/@napi-rs/canvas')); }
  const image = createCanvas(32, 32); image.naturalWidth = 32; image.naturalHeight = 32;
  const source = image.getContext('2d'); source.fillStyle = 'rgba(240,80,160,.7)'; source.fillRect(0, 0, 32, 32);
  const region = parseNativeAnimationAtlas('page.png\nsize:32,32\nshape\nbounds:0,0,32,32\n', { 'page.png': 'page' }).regions.get('shape');
  const pose = { commands: [{ type: 'mesh', region, color: [.5, .8, 1, .6], blend: 'screen', vertices: [0, 0, 32, 0, 29, 32, 0, 32], uvs: [0, 0, 1, 0, 1, 1, 0, 1], triangles: [0, 1, 2, 2, 3, 0], clip: { vertices: [5, 2, 29, 4, 22, 31, 4, 20] } }] };
  const gl = { SAMPLES: 7, getParameter: () => 2, getContextAttributes: () => ({ antialias: true }), createShader() {}, deleteBuffer() {}, deleteProgram() {}, getExtension: () => null };
  const render = backend => {
    const target = createCanvas(64, 64), context = target.getContext('2d'); context.fillStyle = '#123456'; context.fillRect(0, 0, 64, 64); context.globalAlpha = .8;
    const renderer = createNativePoseRenderer({ images: new Map([['page', image]]), createSurface: createCanvas, createMeshSurface: () => ({ getContext: () => gl }), meshBackend: backend });
    renderer.draw(context, pose, { transform: [1.3, .2, -.1, 1.1, 4.25, 3.75], alpha: .7 });
    const result = { pixels: context.getImageData(0, 0, 64, 64).data, diagnostics: renderer.diagnostics };
    renderer.clear(); assert.equal(renderer.cachedPixels, 0); return result;
  };
  const expected = render('cpu'), actual = render('auto');
  assert.deepEqual(actual.pixels, expected.pixels);
  assert.equal(actual.diagnostics.webglUnavailableReason, 'four-sample-antialias-unavailable');
  assert.equal(actual.diagnostics.webglMeshDraws, 0); assert.equal(actual.diagnostics.cpuMeshDraws, 1);
});

test('CPU selection avoids GPU initialization and retained texture eviction stays within the shared pixel budget', () => {
  const require = createRequire(import.meta.url);
  let createCanvas;
  try { ({ createCanvas } = require('@napi-rs/canvas')); }
  catch { ({ createCanvas } = require(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES + '/@napi-rs/canvas')); }
  const image = createCanvas(32, 32); image.naturalWidth = 32; image.naturalHeight = 32;
  image.getContext('2d').fillStyle = '#ffffff'; image.getContext('2d').fillRect(0, 0, 32, 32);
  const region = parseNativeAnimationAtlas('page.png\nsize:32,32\nshape\nbounds:0,0,32,32\n', { 'page.png': 'page' }).regions.get('shape');
  const command = { type: 'mesh', region, color: [1, 1, 1, 1], blend: 'normal', vertices: [0, 0, 32, 0, 32, 32, 0, 32], uvs: [0, 0, 1, 0, 1, 1, 0, 1], triangles: [0, 1, 2, 2, 3, 0], clip: null };
  const renderer = createNativePoseRenderer({ images: new Map([['page', image]]), createSurface: createCanvas, createMeshSurface() { assert.fail('explicit CPU selection must not initialize GPU'); }, meshBackend: 'cpu', maxCachedPixels: 1536 });
  const target = createCanvas(32, 32);
  renderer.draw(target.getContext('2d'), { commands: [command, { ...command, color: [1, .5, .5, 1] }] }, { transform: [1, 0, 0, 1, 0, 0] });
  assert.equal(renderer.diagnostics.cpuMeshDraws, 2); assert.equal(renderer.diagnostics.webglMeshDraws, 0);
  assert.equal(renderer.cachedPixels, 1024); assert.equal(target.getContext('2d').getImageData(16, 16, 1, 1).data[3], 255);
  renderer.clear(); assert.equal(renderer.cachedPixels, 0);
});

test('unimplemented inheritance/timeline types are rejected instead of being silently ignored', () => {
  const rig = smallRig(data => { data.bones[1].inherit = 'noScale'; data.animations.move.bones.root.ik = [{}]; return data; });
  assert.equal(rig.coverage.clips[0].supported, false);
  assert.throws(() => evaluateNativePose(rig, { animation: 'move' }), code('NATIVE_UNSUPPORTED_TRACK'));
});
