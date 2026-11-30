import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { compileNativeAnimation, evaluateNativePose, nativeSymbolAnimationSpecs } from './native-animation.mjs';
import { createNativeSymbolPlacements } from './native-symbol-placement.mjs';
import { PopXRenderer } from './popx-renderer.mjs';

const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const read = name => readFile(new URL(name, import.meta.url));
const near = (actual, expected, label, tolerance = 1e-8) => assert.ok(Math.abs(actual - expected) <= tolerance,
  `${label}: ${actual} != ${expected}`);
const sourceBytes = await read('reference-evidence/native-spine-placement-20261129.json');
const reference = JSON.parse(sourceBytes);
const mobile = JSON.parse(await read('reference-evidence/native-mobile-cell-metrics-20261129.json'));
const collection = JSON.parse(await read('asset-collection.json'));
const verified = new Set();
async function pinned(file) {
  const pin = collection.assets.find(asset => asset.file === file);
  assert.ok(pin && pin.status === 200, 'missing successful source pin: ' + file);
  const bytes = await read(file);
  assert.equal(bytes.length, pin.bytes, file + ' length');
  assert.equal(hash(bytes), pin.sha256, file + ' SHA256');
  verified.add(file);
  return { pin, bytes };
}
const skeletonFile = 'assets/spines-popx-symbols-the-sugar-x.json';
const atlasFile = 'assets/spines-popx-symbols-the-sugar-x.atlas';
const skeleton = await pinned(skeletonFile), atlas = await pinned(atlasFile);
const lines = atlas.bytes.toString().split(/\r?\n/), pages = {};
for (let index = 0; index < lines.length; index++) {
  const name = lines[index].trim();
  if (!name.endsWith('.png') || !lines[index + 1]?.trim().startsWith('size:')) continue;
  const url = new URL(name, atlas.pin.url);
  const pagePin = collection.assets.find(asset => {
    const source = new URL(asset.url); return source.origin === url.origin && source.pathname === url.pathname;
  });
  assert.ok(pagePin, 'missing native symbols atlas page: ' + name);
  await pinned(pagePin.file);
  pages[name] = { asset: pagePin.file, width: pagePin.image.width, height: pagePin.image.height };
}
const rig = compileNativeAnimation({ id: 'symbols', skeleton: JSON.parse(skeleton.bytes), atlas: atlas.bytes.toString(), pages,
  importPolicy: 'observed-popx-20261129', profile: 'symbols' });
const configuration = {
  sourceSha256: reference.source.sha256,
  symbolFill: reference.constants.symbolFill,
  offsetX: reference.constants.offsetX,
  offsetY: reference.constants.offsetY,
  tunedAtBoardWidth: reference.constants.tunedAtBoardWidth,
  tweaks: reference.defaultTweaks,
};
const placements = createNativeSymbolPlacements(rig, configuration);
const measured = mobile.measurement, cell = measured.cells[0].values, boardWidth = measured.board.rect.width;
const input = { centerX: cell.cx, centerY: cell.cy, box: cell.box, boardWidth };
const poseCache = new Map();
function poseFor(symbol, phase, fraction = 0) {
  const animation = symbol[phase], duration = rig.animations.get(animation)?.duration;
  assert.ok(animation && Number.isFinite(duration), symbol.id + ' missing ' + phase);
  const timeSeconds = duration * fraction, key = animation + ':' + timeSeconds;
  if (!poseCache.has(key)) poseCache.set(key, evaluateNativePose(rig, { animation, timeSeconds }));
  return poseCache.get(key);
}
function point(transform, x, y) {
  return { x: transform[0] * x + transform[2] * y + transform[4],
    y: transform[1] * x + transform[3] * y + transform[5] };
}
function boundsAfter(bounds, transform) {
  const low = point(transform, bounds.x, bounds.y), high = point(transform, bounds.x + bounds.width, bounds.y + bounds.height);
  return { x: Math.min(low.x, high.x), y: Math.min(low.y, high.y), w: Math.abs(high.x - low.x), h: Math.abs(high.y - low.y) };
}
function expectedTunedCenter(symbol, values = input) {
  const tweak = reference.defaultTweaks.find(item => item.id === symbol.nativeIndex);
  return { x: values.centerX + (reference.constants.offsetX + tweak.offsetX) * values.boardWidth / reference.constants.tunedAtBoardWidth,
    y: values.centerY + (reference.constants.offsetY + tweak.offsetY) * values.boardWidth / reference.constants.tunedAtBoardWidth };
}

test('the pinned current rig supplies all eleven native clip anchors and the measured default tuning', () => {
  assert.equal(hash(sourceBytes), mobile.activeTuningConclusion.placementReferenceSha256);
  assert.equal(reference.source.sha256, '29d0301e4fb135a5e0f36c6635fbdc900c7980eb5fbe36a5fad90ad590e5a2df');
  assert.equal(measured.trueBoardReady, true);
  assert.deepEqual(measured.spineTweaks.numericSymbolOverrides, {});
  assert.equal(verified.size, 3); // One skeleton, one atlas, its exact single page.
  assert.equal(placements.size, 11);
  assert.deepEqual([...placements.values()].map(symbol => symbol.nativeIndex), Array.from({ length: 11 }, (_, index) => index));
  for (const [id, symbol] of placements) {
    assert.equal(symbol.explosion, nativeSymbolAnimationSpecs[id].pop);
    assert.ok([symbol.reference, symbol.rest.drop, symbol.rest.bounce].every(bounds =>
      [bounds.x, bounds.y, bounds.w, bounds.h].every(Number.isFinite) && bounds.w > 0 && bounds.h > 0), id);
    const pop = poseFor(symbol, 'explosion');
    // The frozen source chooses the pop/explosion frame0 anchor, not a raw
    // setup-pose primary-mesh box. These are evaluated data, not DOM measurements.
    near(symbol.reference.x, pop.bounds.x, id + ' pop anchor x');
    near(symbol.reference.y, -pop.bounds.y - pop.bounds.height, id + ' down-axis anchor y');
    near(symbol.reference.w, pop.bounds.width, id + ' pop anchor width');
    near(symbol.reference.h, pop.bounds.height, id + ' pop anchor height');
  }
  near(placements.get('popx_cube').reference.w, 110, 'current cube full clip width');
  assert.notEqual(placements.get('popx_cube').reference.w, 85, 'do not substitute the primary-mesh pivot width');
});

test('each symbol keeps one source-fitted scale through all native phases and deformed frames', () => {
  let comparisons = 0;
  for (const symbol of placements.values()) {
    const tweak = reference.defaultTweaks.find(item => item.id === symbol.nativeIndex);
    const target = input.box * reference.constants.symbolFill * tweak.scale * tweak.bigMultiplier;
    const scales = [];
    for (const phase of ['drop', 'bounce', 'pulse', 'explosion'].filter(phase => symbol[phase])) {
      for (const fraction of [0, .23, .61, .999]) {
        const pose = poseFor(symbol, phase, fraction), result = symbol.place({ ...input, phase, pose });
        assert.ok(result.transform.every(Number.isFinite), symbol.id + '/' + phase);
        assert.equal(result.transform[0], -result.transform[3]);
        assert.deepEqual(result.transform.slice(1, 3), [0, 0]);
        near(result.scale * Math.max(symbol.reference.w, symbol.reference.h), target, symbol.id + ' fixed native fit');
        scales.push(result.scale); comparisons++;
      }
    }
    assert.equal(new Set(scales).size, 1, symbol.id + ' scale must not refit live bounds');
  }
  assert.equal(comparisons, 168); // Nine ordinary symbols have Pulse; two coins do not.
});

test('drop and bounce register live bottom while preserving horizontal authored motion and scale', () => {
  let differentLiveBounds = 0;
  for (const symbol of placements.values()) for (const phase of ['drop', 'bounce']) {
    const rest = symbol.rest[phase], center = expectedTunedCenter(symbol), transforms = [];
    for (const fraction of [0, .23, .61, .999]) {
      const pose = poseFor(symbol, phase, fraction), placed = symbol.place({ ...input, phase, pose });
      const live = boundsAfter(pose.bounds, placed.transform);
      near(live.y + live.h, center.y + rest.h / 2 * placed.scale, symbol.id + '/' + phase + ' registered bottom');
      const anchorCenter = point(placed.transform, rest.x + rest.w / 2, -(rest.y + rest.h / 2));
      near(anchorCenter.x, center.x, symbol.id + '/' + phase + ' fixed rest x');
      transforms.push(placed.transform);
      if (Math.abs(pose.bounds.height - rest.h) > .1) differentLiveBounds++;
    }
    assert.equal(new Set(transforms.map(transform => transform[4])).size, 1, symbol.id + '/' + phase + ' must not recenter x per frame');
  }
  assert.ok(differentLiveBounds >= 20, 'exercise real deforming poses, not only neutral frames');
});

test('settled poses skip bottom correction and pop or pulse never receives drop registration', () => {
  for (const symbol of placements.values()) {
    const pose = poseFor(symbol, 'bounce', .23), placed = symbol.place({ ...input, phase: 'bounce', pose, settled: true });
    const rest = symbol.rest.bounce, center = expectedTunedCenter(symbol);
    const anchorCenter = point(placed.transform, rest.x + rest.w / 2, -(rest.y + rest.h / 2));
    near(anchorCenter.x, center.x, symbol.id + ' settled x'); near(anchorCenter.y, center.y, symbol.id + ' settled y');
    for (const phase of ['pulse', 'explosion'].filter(phase => symbol[phase])) {
      const first = symbol.place({ ...input, phase, pose: poseFor(symbol, phase, 0) });
      const later = symbol.place({ ...input, phase, pose: poseFor(symbol, phase, .61) });
      assert.deepEqual(later.transform, first.transform, symbol.id + '/' + phase + ' fixed reference translation');
      assert.deepEqual(symbol.place({ ...input, phase, pose: poseFor(symbol, phase, .61), settled: true }).transform,
        later.transform, symbol.id + '/' + phase + ' no settled/drop correction');
    }
  }
});

test('measured phone cells remain board-local and convert once into design or canvas coordinates', () => {
  assert.equal(measured.board.clientWidth, 413); assert.equal(measured.board.clientHeight, 350);
  near(cell.cx, .041 * 413 + .917 * 413 / 12, 'measured rounded-width first column');
  near(cell.cy, .119 * 350 + .733 * 350 / 10 + 3, 'measured cell already includes 3px nudge');
  const boardCanvas = measured.canvases.find(canvas => canvas.id === 'popxBoardCanvas');
  near(measured.board.rect.y - boardCanvas.rect.y, 49, 'PNG-canvas headroom is not a cell offset');
  assert.notEqual(measured.board.rect.y, measured.canvases.find(canvas => canvas.pixelHeight === 696).rect.y,
    'extended Spine canvas origin is distinct from board origin');
  const designScale = 1016 / boardWidth, frameTop = 121.53110047846889;
  for (const symbol of placements.values()) {
    const pose = symbol.settledPose;
    const css = symbol.place({ ...input, phase: 'bounce', pose, settled: true });
    const design = symbol.place({ phase: 'bounce', pose, settled: true,
      centerX: input.centerX * designScale, centerY: frameTop + input.centerY * designScale,
      box: input.box * designScale, boardWidth: 1016 });
    const primary = pose.commands.find(command => command.type === 'mesh') ?? pose.commands[0];
    for (let index = 0; index < primary.vertices.length; index += 2) {
      const direct = point(css.transform, primary.vertices[index], primary.vertices[index + 1]);
      const world = point(design.transform, primary.vertices[index], primary.vertices[index + 1]);
      near(world.x / designScale, direct.x, symbol.id + ' one x scale');
      near((world.y - frameTop) / designScale, direct.y, symbol.id + ' one board y origin');
    }
    const rest = symbol.rest.bounce;
    const center = point(css.transform, rest.x + rest.w / 2, -(rest.y + rest.h / 2));
    const target = expectedTunedCenter(symbol);
    near(measured.board.rect.y + center.y, 166.53125 + target.y, symbol.id + ' actual phone world y');
    assert.ok(Math.abs(measured.board.rect.y + center.y - (boardCanvas.rect.y + target.y)) > 48.9);
  }
});

test('both coin labels follow their own visible primary art instead of a static cell center', () => {
  let followed = 0;
  for (const id of ['popx_multiplier_coin_high', 'popx_multiplier_coin_low']) {
    const symbol = placements.get(id);
    for (const phase of ['drop', 'bounce', 'explosion']) for (const fraction of [.1, .4]) {
      const pose = poseFor(symbol, phase, fraction), placed = symbol.place({ ...input, phase, pose });
      const primary = pose.commands.find(command => command.slot === symbol.slot && command.attachment === symbol.attachment);
      assert.ok(primary, id + '/' + phase + ' visible native coin attachment');
      const points = [];
      for (let index = 0; index < primary.vertices.length; index += 2) points.push(point(placed.transform, primary.vertices[index], primary.vertices[index + 1]));
      const xs = points.map(value => value.x), ys = points.map(value => value.y);
      near(placed.labelX, (Math.min(...xs) + Math.max(...xs)) / 2, id + '/' + phase + ' label x');
      near(placed.labelY, (Math.min(...ys) + Math.max(...ys)) / 2, id + '/' + phase + ' label y');
      if (Math.hypot(placed.labelX - input.centerX, placed.labelY - input.centerY) > .5) followed++;
    }
  }
  assert.ok(followed >= 8, 'actual moving coin poses must exercise label displacement');
  assert.equal(placements.get('popx_multiplier_coin_high').attachment, 'red_white_candy');
  assert.equal(placements.get('popx_multiplier_coin_low').attachment, 'red_candy');
});

test('malformed or mismatched placement references fail before any nonfinite draw transform', () => {
  for (const offset of [undefined, NaN, Infinity, -Infinity, '6']) {
    assert.throws(() => createNativeSymbolPlacements(rig, { ...configuration, offsetX: offset }));
    assert.throws(() => createNativeSymbolPlacements(rig, { ...configuration, offsetY: offset }));
  }
  assert.throws(() => createNativeSymbolPlacements(rig, { ...configuration, sourceSha256: '0'.repeat(64) }));
  const symbol = placements.get('popx_cube');
  assert.throws(() => symbol.place({ ...input, phase: 'bounce', pose: symbol.settledPose, boardWidth: 0 }));
});

test('renderer floors fractional monotonic elapsed time for the integer window contract without granting a ticket action', () => {
  const serverNow = 1795910400000;
  const snapshot = { server_now: serverNow, round: { phase: 'running', cashout_window: { opens_at: serverNow, closes_at: serverNow + 2000 } },
    wallet: { revision: 7, balance: '99.00' }, tickets: [{ slot: 1, allowed_actions: [] }] };
  const before = structuredClone(snapshot);
  const renderer = { animationSet: {}, snapshot, serverObservedAt: 50.125, clock: () => 150.875 };
  const window = PopXRenderer.prototype.nativeWindow.call(renderer);
  assert.equal(window.mode, 'window'); assert.equal(window.remainingMs, 1900);
  assert.equal(window.nativeAnimation, 'Loader_Frame');
  assert.equal(Object.hasOwn(window, 'allowed_actions'), false);
  assert.deepEqual(snapshot, before, 'presentation timing must not change wallet or ticket permission');
  renderer.clock = () => 2050.5;
  assert.equal(PopXRenderer.prototype.nativeWindow.call(renderer).reason, 'WINDOW_CLOSED');
  assert.deepEqual(snapshot.tickets[0].allowed_actions, []);
});
