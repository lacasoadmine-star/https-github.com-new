import { drawNativeSprite } from './popx-media.mjs';

/**
 * Own, deliberately bounded interpreter for the pinned PopX 4.2 JSON data.
 * No provider application code, outcome selection, network requests or RAF loop.
 * Coordinates remain in the authored, Y-up skeleton space. Callers choose one
 * fixed canvas transform; fitting each animated pose would distort the motion.
 *
 * Format references: https://esotericsoftware.com/spine-json-format and
 * https://esotericsoftware.com/spine-api-reference-4.2 (absolute Bezier handles).
 */
export const nativeAnimationCapabilities = Object.freeze({
  version: 'popx-native-subset/1', skeleton: '4.2',
  bones: ['rotate', 'translate', 'scale', 'shear'], slots: ['attachment', 'rgba'],
  attachments: ['region', 'mesh', 'clipping'], attachmentTracks: ['deform', 'sequence'],
  sequences: ['hold', 'once', 'loop', 'onceReverse'], blends: ['normal', 'additive', 'screen', 'multiply'],
  curves: ['linear', 'stepped', 'absolute-channel-bezier'], drawOrder: true,
  unsupported: ['constraints', 'non-normal bone inheritance', 'nonmonotonic Bezier time handles', 'linked meshes', 'two-color tint', 'animation mixing', 'physics', 'event/audio timelines'],
});

/** Exact public spelling is retained; the two coin tiers are presentation roles. */
export const nativeSymbolAnimationSpecs = Object.freeze({
  popx_blueberry: { nativeIndex: 0, slot: 'bluebarry', attachment: 'bluebarry', drop: 'Bluebarry_Drop', bounce: 'Bluebarry_second_bounce', pulse: 'Bluebarry_Pulse', pop: 'Bluebarry_Explosion' },
  popx_raspberry: { nativeIndex: 1, slot: 'rasberry', attachment: 'rasberry', drop: 'Rasperry__Drop', bounce: 'Rasperry_second_bounce', pulse: 'Rasperry_Pulse', pop: 'Rasperry_Explosion' },
  popx_orange: { nativeIndex: 2, slot: 'orange', attachment: 'orange', drop: 'Orange__Drop', bounce: 'Orange_second_bounce', pulse: 'Orange_Pulse', pop: 'Orange_Explosion' },
  popx_kiwi: { nativeIndex: 3, slot: 'kiwi', attachment: 'kiwi', drop: 'Kiwi_Drop', bounce: 'Kiwi_second_bounce', pulse: 'Kiwi_Pulse', pop: 'Kiwi_Explosion' },
  popx_heart: { nativeIndex: 4, slot: 'Heart', attachment: 'Heart', drop: 'Heart_Drop', bounce: 'Heart_second_bounce', pulse: 'Heart_Pulse', pop: 'Heart_Explosion' },
  popx_cylinder: { nativeIndex: 5, slot: 'cylinder', attachment: 'cylinder', drop: 'Cylinder_Drop', bounce: 'Cylinder_second_bounce', pulse: 'Cylinder_Pulse', pop: 'Cylinder_Explosion' },
  popx_cube: { nativeIndex: 6, slot: 'cube', attachment: 'cube', drop: 'Cube_Drop', bounce: 'Cube_second_bounce', pulse: 'Cube_Pulse', pop: 'Cube_Explosion' },
  popx_star: { nativeIndex: 7, slot: 'star', attachment: 'star', drop: 'Star_Drop', bounce: 'Star_second_bounce', pulse: 'Star_Pulse', pop: 'Star_Explosion' },
  popx_flower: { nativeIndex: 8, slot: 'flower', attachment: 'flower', drop: 'Flower_Drop', bounce: 'Flower_second_bounce', pulse: 'Flower_Pulse', pop: 'Flower_Explosion' },
  popx_multiplier_coin_high: { nativeIndex: 9, slot: 'red_candy', attachment: 'red_white_candy', drop: 'Big_White_Red_Drop', bounce: 'Big_White_Red_second_bounce', pulse: null, pop: 'Big_White_Red_Explosion' },
  popx_multiplier_coin_low: { nativeIndex: 10, slot: 'red_candy', attachment: 'red_candy', drop: 'Big_Red_Drop', bounce: 'Big_Red_second_bounce', pulse: null, pop: 'Big_Red_Explosion' },
});

export const observedPopXImportPolicy = Object.freeze({
  name: 'observed-popx-20261129', sourceURL: 'https://static.ssg-public.com/cache/b4/XGames/Content/Scripts/PopX/PopX.spine.js',
  bytes: 164102, sha256: '29d0301e4fb135a5e0f36c6635fbdc900c7980eb5fbe36a5fad90ad590e5a2df',
  sequenceDefinitionOffsets: [79505, 99476, 144418], guardedCallOffsets: [81423, 101440, 146131],
  staticOnlyGuardOffsets: [121948, 154688],
});

const IDENTITY = [1, 0, 0, 1, 0, 0];
const TAU = Math.PI / 180;
const EPS = 1e-9;
const own = (object, key) => Object.prototype.hasOwnProperty.call(object, key);
const finite = value => typeof value === 'number' && Number.isFinite(value);
const clamp = (value, lo, hi) => Math.min(hi, Math.max(lo, value));
const frameTime = frame => frame.time ?? 0;
const count = (object, name) => { object[name] = (object[name] ?? 0) + 1; };

export class NativeAnimationError extends Error {
  constructor(code, detail = {}) { super(code); this.name = 'NativeAnimationError'; this.code = code; this.detail = detail; }
}
function reject(code, detail) { throw new NativeAnimationError(code, detail); }
function number(value, fallback = 0) {
  if (value === undefined) return fallback;
  if (!finite(value)) reject('NATIVE_NUMBER_INVALID');
  return value;
}
function rgba(value = 'ffffffff') {
  if (typeof value !== 'string' || !/^[0-9a-f]{6}([0-9a-f]{2})?$/i.test(value)) reject('NATIVE_COLOR_INVALID');
  if (value.length === 6) value += 'ff';
  return [0, 2, 4, 6].map(offset => parseInt(value.slice(offset, offset + 2), 16) / 255);
}
function matrix(x, y, rotation, scaleX, scaleY, shearX = 0, shearY = 0) {
  const a = (rotation + shearX) * TAU, b = (rotation + 90 + shearY) * TAU;
  return [Math.cos(a) * scaleX, Math.sin(a) * scaleX, Math.cos(b) * scaleY, Math.sin(b) * scaleY, x, y];
}
function multiply(p, q) {
  return [p[0] * q[0] + p[2] * q[1], p[1] * q[0] + p[3] * q[1],
    p[0] * q[2] + p[2] * q[3], p[1] * q[2] + p[3] * q[3],
    p[0] * q[4] + p[2] * q[5] + p[4], p[1] * q[4] + p[3] * q[5] + p[5]];
}
function point(m, x, y) { return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]; }
const cubic = (a, b, c, d, t) => (1 - t) ** 3 * a + 3 * (1 - t) ** 2 * t * b + 3 * (1 - t) * t * t * c + t ** 3 * d;

/** 4.2 handles contain absolute time/value pairs, not CSS easing fractions. */
export function nativeBezierValue(time, time0, value0, time1, value1, handles) {
  if (![time, time0, value0, time1, value1, ...handles].every(finite) || handles.length !== 4 || time1 <= time0) reject('NATIVE_CURVE_INVALID');
  if (handles[0] < time0 - 0.002 || handles[0] > time1 + 0.002 || handles[2] < time0 - 0.002 || handles[2] > time1 + 0.002) reject('NATIVE_NONMONOTONIC_TIME_CURVE', { time0, time1, handles });
  if (time <= time0) return value0;
  if (time >= time1) return value1;
  let lo = 0, hi = 1;
  for (let i = 0; i < 34; i++) {
    const u = (lo + hi) / 2;
    if (cubic(time0, handles[0], handles[2], time1, u) < time) lo = u; else hi = u;
  }
  return cubic(value0, handles[1], handles[3], value1, (lo + hi) / 2);
}
function lastFrame(frames, time) {
  let lo = 0, hi = frames.length;
  while (lo < hi) { const mid = (lo + hi) >>> 1; if (frameTime(frames[mid]) <= time) lo = mid + 1; else hi = mid; }
  return lo - 1;
}
function interpolate(frames, time, read, defaults, channels = defaults.length) {
  if (!frames?.length) return defaults.slice();
  const index = lastFrame(frames, time);
  if (index < 0) return defaults.slice();
  const a = frames[index], av = read(a);
  if (index === frames.length - 1 || a.curve === 'stepped') return av;
  const b = frames[index + 1], bv = read(b), t0 = frameTime(a), t1 = frameTime(b);
  if (t1 <= t0) return bv;
  return av.map((value, channel) => Array.isArray(a.curve)
    ? nativeBezierValue(time, t0, value, t1, bv[channel], a.curve.slice(channel * 4, channel * 4 + 4))
    : value + (bv[channel] - value) * clamp((time - t0) / (t1 - t0), 0, 1));
}
function vectorTrack(frames, time, defaultValue = 0) {
  return interpolate(frames, time, frame => [number(frame.x, defaultValue), number(frame.y, defaultValue)], [defaultValue, defaultValue]);
}
function scalarTrack(frames, time) { return interpolate(frames, time, frame => [number(frame.value)], [0])[0]; }

/** Parse exact atlas pages, rotation and trim. Missing page mappings stay explicit. */
export function parseNativeAnimationAtlas(text, pageAssets = {}) {
  if (typeof text !== 'string' || !text.trim()) reject('NATIVE_ATLAS_REQUIRED');
  const regions = new Map(), pages = new Map();
  const lines = text.split(/\r?\n/); let page = null, name = null, properties = {};
  function finish() {
    if (name === null) return;
    const values = properties.bounds?.split(',').map(Number), offsets = properties.offsets?.split(',').map(Number);
    if (!values || values.length !== 4 || !values.every(finite) || values[2] <= 0 || values[3] <= 0) reject('NATIVE_ATLAS_BOUNDS', { name });
    const [x, y, w, h] = values;
    const rotation = ['90', 'true'].includes(properties.rotate) ? 90 : 0;
    if (properties.rotate && !['0', 'false', '90', 'true'].includes(properties.rotate)) reject('NATIVE_ATLAS_ROTATION', { name });
    const [ox, oy, ow, oh] = offsets ?? [0, 0, w, h];
    if (![ox, oy, ow, oh].every(finite) || ox < 0 || oy < 0 || ow < w + ox || oh < h + oy) reject('NATIVE_ATLAS_TRIM', { name });
    const frame = { x, y, w: rotation ? h : w, h: rotation ? w : h };
    if (x < 0 || y < 0 || x + frame.w > page.width || y + frame.h > page.height) reject('NATIVE_ATLAS_PAGE_BOUNDS', { name });
    if (regions.has(name)) reject('NATIVE_ATLAS_DUPLICATE_REGION', { name });
    regions.set(name, { name, page: page.name, asset: page.asset, frame, rotation,
      sourceSize: { w: ow, h: oh }, spriteSourceSize: { x: ox, y: oh - oy - h, w, h } });
    name = null; properties = {};
  }
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index].trim();
    if (!line) { finish(); continue; }
    if (!line.includes(':')) {
      finish();
      if (/\.png$/i.test(line) && /^size:/.test(lines[index + 1]?.trim() ?? '')) {
        const size = lines[index + 1].trim().slice(5).split(',').map(Number), mapped = pageAssets[line];
        if (size.length !== 2 || size.some(value => !Number.isSafeInteger(value) || value <= 0) || pages.has(line)) reject('NATIVE_ATLAS_PAGE', { page: line });
        page = { name: line, width: size[0], height: size[1], asset: typeof mapped === 'string' ? mapped : mapped?.asset ?? null };
        if (mapped?.width !== undefined && (mapped.width !== page.width || mapped.height !== page.height)) reject('NATIVE_ATLAS_PAGE_DIMENSIONS', { page: line });
        pages.set(line, page);
      } else { if (!page) reject('NATIVE_ATLAS_WITHOUT_PAGE'); name = line; }
    } else if (name !== null) {
      const at = line.indexOf(':'); properties[line.slice(0, at)] = line.slice(at + 1);
    }
  }
  finish(); return { regions, pages };
}

function validateFrames(frames, channels, path, issues) {
  if (!Array.isArray(frames) || !frames.length) { issues.push({ code: 'EMPTY_TIMELINE', path }); return; }
  let previous = -Infinity;
  for (let index = 0; index < frames.length; index++) {
    const frame = frames[index];
    const time = frameTime(frame);
    if (!finite(time) || time < 0 || time < previous) issues.push({ code: 'INVALID_KEY_TIME', path });
    previous = time;
    if (frame.curve !== undefined && frame.curve !== 'stepped' && (!Array.isArray(frame.curve) || frame.curve.length !== channels * 4 || !frame.curve.every(finite))) issues.push({ code: 'UNSUPPORTED_CURVE', path });
    if (Array.isArray(frame.curve) && index < frames.length - 1) {
      const end = frameTime(frames[index + 1]);
      for (let channel = 0; channel < channels; channel++) {
        const handles = frame.curve.slice(channel * 4, channel * 4 + 4);
        if (handles[0] < time - 0.002 || handles[0] > end + 0.002 || handles[2] < time - 0.002 || handles[2] > end + 0.002) issues.push({ code: 'NONMONOTONIC_BEZIER_TIME_HANDLES', path, time, end, handles });
      }
    }
  }
}
function animationInfo(rig, name, source) {
  const issues = [...rig.baseIssues], tracks = {}, durationTimes = [0];
  function frames(values, channels, path) { validateFrames(values, channels, path, issues); for (const f of values ?? []) durationTimes.push(frameTime(f)); }
  for (const group of Object.keys(source)) if (!['bones', 'slots', 'attachments', 'drawOrder'].includes(group)) issues.push({ code: 'UNSUPPORTED_TIMELINE_GROUP', path: group });
  for (const [bone, timelines] of Object.entries(source.bones ?? {})) {
    if (!rig.boneIndex.has(bone)) issues.push({ code: 'UNKNOWN_BONE', path: bone });
    for (const [type, values] of Object.entries(timelines)) {
      count(tracks, 'bones.' + type);
      if (!nativeAnimationCapabilities.bones.includes(type)) issues.push({ code: 'UNSUPPORTED_BONE_TRACK', path: bone + '/' + type });
      frames(values, type === 'rotate' ? 1 : 2, bone + '/' + type);
    }
  }
  for (const [slot, timelines] of Object.entries(source.slots ?? {})) {
    if (!rig.slotIndex.has(slot)) issues.push({ code: 'UNKNOWN_SLOT', path: slot });
    for (const [type, values] of Object.entries(timelines)) {
      count(tracks, 'slots.' + type);
      if (!nativeAnimationCapabilities.slots.includes(type)) issues.push({ code: 'UNSUPPORTED_SLOT_TRACK', path: slot + '/' + type });
      frames(values, type === 'rgba' ? 4 : 0, slot + '/' + type);
    }
  }
  for (const [skin, slots] of Object.entries(source.attachments ?? {})) for (const [slot, attachments] of Object.entries(slots)) for (const [attachment, timelines] of Object.entries(attachments)) {
    if (!rig.skins.get(skin)?.[slot]?.[attachment]) issues.push({ code: 'UNKNOWN_ATTACHMENT', path: skin + '/' + slot + '/' + attachment });
    for (const [type, values] of Object.entries(timelines)) {
      count(tracks, 'attachments.' + type);
      if (!nativeAnimationCapabilities.attachmentTracks.includes(type)) issues.push({ code: 'UNSUPPORTED_ATTACHMENT_TRACK', path: attachment + '/' + type });
      frames(values, type === 'deform' ? 1 : 0, attachment + '/' + type);
      if (type === 'sequence') for (const value of values) if (!nativeAnimationCapabilities.sequences.includes(value.mode ?? 'hold')) issues.push({ code: 'UNSUPPORTED_SEQUENCE_MODE', path: attachment, mode: value.mode });
    }
  }
  if (source.drawOrder) { count(tracks, 'drawOrder'); frames(source.drawOrder, 0, 'drawOrder'); }
  return { name, source, duration: Math.max(...durationTimes), tracks, issues };
}
function attachment(rig, skin, slot, name) {
  if (name === null || name === undefined) return null;
  return rig.skins.get(skin)?.[slot]?.[name] ?? rig.skins.get('default')?.[slot]?.[name] ?? null;
}
function attachmentTrack(info, skin, slot, name) { return info?.source.attachments?.[skin]?.[slot]?.[name] ?? {}; }
const attachmentKey = (skin, slot, name) => JSON.stringify([skin, slot, name]);
function slotAt(rig, info, slot, skin, time) {
  const tracks = info?.source.slots?.[slot.name] ?? {};
  const index = tracks.attachment ? lastFrame(tracks.attachment, time) : -1;
  let name = index < 0 ? slot.attachment ?? null : tracks.attachment[index].name ?? null;
  if (rig.nullAttachments.has(attachmentKey(skin, slot.name, name))) name = null;
  const color = interpolate(tracks.rgba, time, frame => rgba(frame.color), rgba(slot.color));
  return { name, color, attachment: attachment(rig, skin, slot.name, name) };
}

/** Own implementation of the observed import semantics, never frame synthesis. */
function reconcileObservedImport(rig, profile) {
  const sequenceProfiles = ['symbols', 'footer', 'multiplier'];
  if (![...sequenceProfiles, 'pomegranate', 'roundLoader', 'logo'].includes(profile)) reject('NATIVE_IMPORT_PROFILE_REQUIRED');
  const changes = [];
  if (profile === 'logo') return changes;
  for (const skin of rig.data.skins) for (const [slot, attachments] of Object.entries(skin.attachments ?? {})) for (const [name, item] of Object.entries(attachments)) {
    if (!['mesh', 'region'].includes(item.type ?? 'region')) continue;
    const path = item.path ?? name, seq = item.sequence;
    if (!seq) {
      if (!rig.atlas.regions.has(path)) { rig.nullAttachments.add(attachmentKey(skin.name, slot, name)); changes.push({ kind: 'null-static-attachment', skin: skin.name, slot, attachment: name, missingRegion: path }); }
      continue;
    }
    if (!sequenceProfiles.includes(profile)) continue;
    if (!Number.isSafeInteger(seq.count) || seq.count < 1 || seq.count > 10000) reject('NATIVE_SEQUENCE_DECLARATION');
    const original = { count: seq.count, start: seq.start ?? 0, digits: seq.digits ?? 0, setup: seq.setup ?? 0 };
    const names = Array.from({ length: original.count }, (_, index) => path + String(original.start + index).padStart(original.digits, '0'));
    const first = names.findIndex(region => rig.atlas.regions.has(region));
    if (first < 0) { rig.nullAttachments.add(attachmentKey(skin.name, slot, name)); changes.push({ kind: 'null-empty-sequence', skin: skin.name, slot, attachment: name, original }); continue; }
    let end = first;
    while (end < names.length && rig.atlas.regions.has(names[end])) end++;
    const count = end - first;
    seq.start = original.start + first; seq.count = count; seq.setup = clamp(original.setup - first, 0, count - 1);
    if (first || count !== original.count) changes.push({ kind: 'contiguous-native-sequence', skin: skin.name, slot, attachment: name, original,
      reconciled: { count: seq.count, start: seq.start, digits: original.digits, setup: seq.setup }, leadingSkipped: first, discardedTail: original.count - end,
      firstRegion: names[first], lastRegion: names[end - 1] });
  }
  return changes;
}
function sequenceIndex(sequence, frames, time) {
  let index = sequence.setup ?? 0;
  const at = frames?.length ? lastFrame(frames, time) : -1;
  if (at >= 0) {
    const frame = frames[at], mode = frame.mode ?? 'hold'; index = frame.index ?? 0;
    if (!nativeAnimationCapabilities.sequences.includes(mode)) reject('NATIVE_SEQUENCE_MODE', { mode });
    if (mode !== 'hold') {
      let delay;
      for (let i = 0; i <= at; i++) if (frames[i].delay !== undefined) delay = frames[i].delay;
      if (!finite(delay) || delay <= 0) reject('NATIVE_SEQUENCE_DELAY');
      const advanced = index + Math.floor(Math.max(0, time - frameTime(frame)) / delay + 1e-7);
      index = mode === 'loop' ? advanced % sequence.count : mode === 'onceReverse' ? Math.max(sequence.count - 1 - advanced, 0) : Math.min(advanced, sequence.count - 1);
    }
  }
  if (!Number.isSafeInteger(index) || index < 0 || index >= sequence.count) reject('NATIVE_SEQUENCE_INDEX', { index });
  return index;
}
function regionName(item, name, sequenceFrames, time) {
  const path = item.path ?? name;
  if (!item.sequence) return path;
  const seq = item.sequence;
  if (!Number.isSafeInteger(seq.count) || seq.count < 1 || seq.count > 10000 || !Number.isSafeInteger(seq.start ?? 0) || !Number.isSafeInteger(seq.digits ?? 0)) reject('NATIVE_SEQUENCE_DECLARATION');
  return path + String((seq.start ?? 0) + sequenceIndex(seq, sequenceFrames, time)).padStart(seq.digits ?? 0, '0');
}

function dependencyTimes(rig, info, skin) {
  const points = new Set([0, info.duration]);
  for (const timelines of Object.values(info.source.slots ?? {})) for (const values of Object.values(timelines)) for (const frame of values) points.add(frameTime(frame));
  for (const [slot, attachments] of Object.entries(info.source.attachments?.[skin] ?? {})) for (const [name, tracks] of Object.entries(attachments)) {
    const item = attachment(rig, skin, slot, name);
    let delay = 0;
    for (let index = 0; index < (tracks.sequence?.length ?? 0); index++) {
      const frame = tracks.sequence[index], time = frameTime(frame), end = frameTime(tracks.sequence[index + 1] ?? { time: info.duration });
      points.add(time); delay = frame.delay ?? delay;
      if (delay > 0 && item?.sequence) {
        const steps = Math.min(10000, Math.ceil((end - time) / delay));
        for (let step = 1; step <= steps; step++) points.add(Math.min(end, time + step * delay));
      }
    }
  }
  const sorted = [...points].filter(time => time >= 0 && time <= info.duration).sort((a, b) => a - b), result = new Set(sorted);
  for (let index = 1; index < sorted.length; index++) {
    const a = sorted[index - 1], b = sorted[index];
    // Dependency state is discrete. Extra quartiles cover native alpha fades;
    // numeric curves themselves are evaluated exactly, not frame-baked.
    for (const fraction of [0.000001, 0.25, 0.5, 0.75, 0.999999]) result.add(a + (b - a) * fraction);
  }
  return [...result].sort((a, b) => a - b);
}
function coverageFor(rig, info, skin = 'default') {
  const missing = new Map(), required = new Set(), usedAttachments = new Set();
  const noteMissing = (key, value) => { if (!missing.has(key)) missing.set(key, value); };
  for (const time of dependencyTimes(rig, info, skin)) for (const slot of rig.data.slots) {
    const state = slotAt(rig, info, slot, skin, time), item = state.attachment;
    if (!state.name || state.color[3] <= 0) continue;
    const key = slot.name + '/' + state.name; usedAttachments.add(key);
    if (!item) { noteMissing('attachment:' + key, { code: 'MISSING_ATTACHMENT', slot: slot.name, attachment: state.name }); continue; }
    const type = item.type ?? 'region';
    if (!nativeAnimationCapabilities.attachments.includes(type)) { noteMissing('type:' + key, { code: 'UNSUPPORTED_ATTACHMENT_TYPE', slot: slot.name, attachment: state.name, type }); continue; }
    if (type === 'clipping') continue;
    const name = regionName(item, state.name, attachmentTrack(info, skin, slot.name, state.name).sequence, time), region = rig.atlas.regions.get(name);
    if (!region) noteMissing('region:' + name, { code: 'MISSING_REACHABLE_REGION', region: name, slot: slot.name, firstObservedTime: time });
    else { required.add(name); if (!region.asset) noteMissing('page:' + region.page, { code: 'MISSING_REACHABLE_PAGE', page: region.page }); }
  }
  return { animation: info.name, skin, durationSeconds: info.duration, supported: !info.issues.length && !missing.size,
    unsupportedTracks: info.issues, missing: [...missing.values()], requiredRegions: [...required].sort(), usedAttachments: [...usedAttachments].sort(),
    dependencyMethod: 'All discrete attachment/sequence boundaries with interior alpha samples; runtime still rejects every unresolved active region. No alias or missing-frame substitution.' };
}

/** Compilation audits every clip separately, so unused declarations do not veto valid clips. */
export function compileNativeAnimation({ skeleton, atlas, pages = {}, id = 'popx', importPolicy = 'strict', profile = null } = {}) {
  const data = typeof skeleton === 'string' ? JSON.parse(skeleton) : structuredClone(skeleton);
  if (!data || !/^4\.2\./.test(data.skeleton?.spine ?? '') || !Array.isArray(data.bones) || !Array.isArray(data.slots) || !Array.isArray(data.skins)) reject('NATIVE_42_DATA_REQUIRED');
  const rig = { id, data, atlas: typeof atlas === 'string' ? parseNativeAnimationAtlas(atlas, pages) : atlas, boneIndex: new Map(), slotIndex: new Map(), skins: new Map(), animations: new Map(), baseIssues: [], nullAttachments: new Set() };
  if (!(rig.atlas?.regions instanceof Map) || !(rig.atlas?.pages instanceof Map)) reject('NATIVE_ATLAS_REQUIRED');
  if (!['strict', observedPopXImportPolicy.name].includes(importPolicy)) reject('NATIVE_IMPORT_POLICY_UNSUPPORTED');
  rig.importReport = { policy: importPolicy, profile, source: importPolicy === 'strict' ? null : observedPopXImportPolicy,
    changes: importPolicy === 'strict' ? [] : reconcileObservedImport(rig, profile) };
  for (const group of ['ik', 'transform', 'path', 'physics', 'events']) if (data[group]?.length || data[group] && Object.keys(data[group]).length) rig.baseIssues.push({ code: 'UNSUPPORTED_SKELETON_GROUP', path: group });
  data.bones.forEach((bone, index) => {
    if (typeof bone.name !== 'string' || rig.boneIndex.has(bone.name) || bone.parent && !rig.boneIndex.has(bone.parent)) reject('NATIVE_BONE_HIERARCHY');
    if ((bone.transform ?? bone.inherit ?? 'normal') !== 'normal' || bone.skin) rig.baseIssues.push({ code: 'UNSUPPORTED_BONE_INHERITANCE', path: bone.name });
    rig.boneIndex.set(bone.name, index);
  });
  data.slots.forEach((slot, index) => {
    if (!rig.boneIndex.has(slot.bone) || rig.slotIndex.has(slot.name)) reject('NATIVE_SLOT_INVALID');
    if (slot.dark || !nativeAnimationCapabilities.blends.includes(slot.blend ?? 'normal')) rig.baseIssues.push({ code: 'UNSUPPORTED_SLOT_COLOR_BLEND', path: slot.name });
    rgba(slot.color); rig.slotIndex.set(slot.name, index);
  });
  for (const skin of data.skins) { if (rig.skins.has(skin.name)) reject('NATIVE_SKIN_DUPLICATE'); rig.skins.set(skin.name, skin.attachments ?? {}); }
  if (!rig.skins.has('default')) reject('NATIVE_DEFAULT_SKIN_REQUIRED');
  for (const [name, source] of Object.entries(data.animations ?? {})) rig.animations.set(name, animationInfo(rig, name, source));
  const declarations = [], attachmentTypes = {}, trackCounts = {};
  for (const [skin, slots] of rig.skins) for (const [slot, attachments] of Object.entries(slots)) for (const [name, item] of Object.entries(attachments)) {
    count(attachmentTypes, item.type ?? 'region');
    if (!['region', 'mesh'].includes(item.type ?? 'region')) continue;
    const sequence = item.sequence, names = sequence ? Array.from({ length: sequence.count }, (_, index) => (item.path ?? name) + String((sequence.start ?? 0) + index).padStart(sequence.digits ?? 0, '0')) : [item.path ?? name];
    const missing = names.filter(region => !rig.atlas.regions.has(region));
    if (missing.length) declarations.push({ skin, slot, attachment: name, declaredCount: names.length, missingRegions: missing });
  }
  const clips = [...rig.animations.values()].map(info => { for (const [track, n] of Object.entries(info.tracks)) trackCounts[track] = (trackCounts[track] ?? 0) + n; return coverageFor(rig, info); });
  rig.coverage = { id, importPolicy, profile, spine: data.skeleton.spine, bones: data.bones.length, slots: data.slots.length, attachmentTypes, trackCounts,
    pages: [...rig.atlas.pages.values()], rawMissingDeclarations: declarations, clips,
    supportedClips: clips.filter(clip => clip.supported).map(clip => clip.animation), unsupportedClips: clips.filter(clip => !clip.supported).map(clip => clip.animation) };
  return rig;
}

function deformedValues(item, frames, time, vertexCount, weightedCount) {
  const length = weightedCount === null ? vertexCount * 2 : weightedCount * 2;
  const zero = () => new Array(length).fill(0);
  function read(frame) {
    const values = zero(), offset = frame.offset ?? 0, incoming = frame.vertices ?? [];
    if (!Number.isSafeInteger(offset) || offset < 0 || offset + incoming.length > length || !incoming.every(finite)) reject('NATIVE_DEFORM_BOUNDS');
    incoming.forEach((value, index) => { values[offset + index] = value; }); return values;
  }
  if (!frames?.length) return zero();
  const index = lastFrame(frames, time); if (index < 0) return zero();
  const a = frames[index], values = read(a); if (index === frames.length - 1 || a.curve === 'stepped') return values;
  const b = frames[index + 1], next = read(b), t0 = frameTime(a), t1 = frameTime(b);
  const mix = Array.isArray(a.curve) ? nativeBezierValue(time, t0, 0, t1, 1, a.curve) : clamp((time - t0) / (t1 - t0), 0, 1);
  return values.map((value, i) => value + (next[i] - value) * mix);
}
function vertexInfluences(item, vertexCount, boneCount) {
  const values = item.vertices;
  if (!Array.isArray(values) || !values.every(finite)) reject('NATIVE_VERTICES_INVALID');
  if (values.length === vertexCount * 2) return null;
  const vertices = []; let at = 0, total = 0;
  for (let v = 0; v < vertexCount; v++) {
    const count = values[at++], influences = []; let weightSum = 0;
    if (!Number.isSafeInteger(count) || count < 1 || count > boneCount) reject('NATIVE_WEIGHT_COUNT');
    for (let i = 0; i < count; i++) {
      const bone = values[at++], x = values[at++], y = values[at++], weight = values[at++];
      if (!Number.isSafeInteger(bone) || bone < 0 || bone >= boneCount || ![x, y, weight].every(finite) || weight < 0) reject('NATIVE_WEIGHT_INVALID');
      influences.push({ bone, x, y, weight }); weightSum += weight; total++;
    }
    if (Math.abs(weightSum - 1) > 0.001) reject('NATIVE_WEIGHT_SUM');
    vertices.push(influences);
  }
  if (at !== values.length) reject('NATIVE_WEIGHT_DATA_LENGTH');
  return { vertices, total };
}
function worldVertices(item, frames, time, bone, bones, vertexCount) {
  const influences = vertexInfluences(item, vertexCount, bones.length), deform = deformedValues(item, frames, time, vertexCount, influences?.total ?? null), result = [];
  if (!influences) for (let index = 0; index < vertexCount; index++) result.push(...point(bone, item.vertices[index * 2] + deform[index * 2], item.vertices[index * 2 + 1] + deform[index * 2 + 1]));
  else {
    let index = 0;
    for (const vertex of influences.vertices) {
      let x = 0, y = 0;
      for (const influence of vertex) { const position = point(bones[influence.bone], influence.x + deform[index++], influence.y + deform[index++]); x += position[0] * influence.weight; y += position[1] * influence.weight; }
      result.push(x, y);
    }
  }
  return result;
}
function drawOrder(rig, frames, time) {
  const original = rig.data.slots.map((_, index) => index), index = frames ? lastFrame(frames, time) : -1;
  if (index < 0 || !frames[index].offsets?.length) return original;
  const result = new Array(original.length).fill(null), moved = new Set();
  for (const offset of frames[index].offsets) {
    const source = rig.slotIndex.get(offset.slot), target = source + offset.offset;
    if (!Number.isSafeInteger(source) || !Number.isSafeInteger(target) || target < 0 || target >= result.length || moved.has(source) || result[target] !== null) reject('NATIVE_DRAW_ORDER_INVALID');
    moved.add(source); result[target] = source;
  }
  const rest = original.filter(index => !moved.has(index)); let at = 0;
  return result.map(value => value === null ? rest[at++] : value);
}

/** Stable primary-art pivot from a neutral authored clip, never refit per frame. */
export function nativeAttachmentPlacement(rig, { slot, attachment: name, skin = 'default', neutralAnimation, neutralTimeSeconds = 0 } = {}) {
  const index = rig.slotIndex.get(slot), item = attachment(rig, skin, slot, name);
  if (index === undefined || !item || !['region', 'mesh'].includes(item.type ?? 'region')) reject('NATIVE_PLACEMENT_ATTACHMENT');
  const symbolSpec = Object.values(nativeSymbolAnimationSpecs).find(spec => spec.slot === slot && spec.attachment === name);
  const referenceAnimation = neutralAnimation === undefined ? symbolSpec?.bounce ?? null : neutralAnimation;
  let reference = { animation: referenceAnimation, timeSeconds: neutralTimeSeconds, source: referenceAnimation ? 'fixed native clip neutral primary-attachment pose' : 'raw setup pose; no symbol mapping inferred' }, referencedVertices = null;
  if (referenceAnimation !== null) {
    const pose = evaluateNativePose(rig, { animation: referenceAnimation, timeSeconds: neutralTimeSeconds, skin });
    const command = pose.commands.find(command => command.slot === slot && command.attachment === name)
      ?? pose.commands.find(command => command.attachment === name && command.blend === 'normal')
      ?? pose.commands.find(command => command.attachment === name);
    if (!command) reject('NATIVE_NEUTRAL_ATTACHMENT_MISSING', { animation: referenceAnimation, slot, attachment: name });
    referencedVertices = command.vertices; reference.slot = command.slot;
  }
  const bones = [];
  for (const setup of rig.data.bones) {
    const local = matrix(number(setup.x), number(setup.y), number(setup.rotation), number(setup.scaleX, 1), number(setup.scaleY, 1), number(setup.shearX), number(setup.shearY));
    bones.push(setup.parent ? multiply(bones[rig.boneIndex.get(setup.parent)], local) : local);
  }
  const bone = bones[rig.boneIndex.get(rig.data.slots[index].bone)]; let vertices;
  if (item.type === 'mesh') vertices = worldVertices(item, null, 0, bone, bones, item.uvs.length / 2);
  else {
    const w = number(item.width), h = number(item.height), transform = multiply(bone, matrix(number(item.x), number(item.y), number(item.rotation), number(item.scaleX, 1), number(item.scaleY, 1)));
    vertices = [-w / 2, -h / 2, w / 2, -h / 2, w / 2, h / 2, -w / 2, h / 2].flatMap((_, i, all) => i % 2 ? [] : point(transform, all[i], all[i + 1]));
  }
  if (referencedVertices) vertices = referencedVertices;
  const xs = vertices.filter((_, i) => i % 2 === 0), ys = vertices.filter((_, i) => i % 2 === 1);
  const bounds = { x: Math.min(...xs), y: Math.min(...ys), width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) };
  return { slot, attachment: name, reference, bounds, pivot: { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 },
    transformTo(centerX, centerY, scale) {
      if (![centerX, centerY, scale].every(finite) || scale <= 0) reject('NATIVE_PLACEMENT_SCALE');
      return [scale, 0, 0, -scale, centerX - (bounds.x + bounds.width / 2) * scale, centerY + (bounds.y + bounds.height / 2) * scale];
    } };
}

/** Strict clips reject incomplete coverage before drawing; exact-frame mode is explicit. */
export function evaluateNativePose(rig, { animation = null, timeSeconds = 0, loop = false, skin = 'default', requireComplete = true, slots = null } = {}) {
  if (!finite(timeSeconds) || timeSeconds < 0 || !rig.skins.has(skin)) reject('NATIVE_POSE_INPUT');
  const info = animation === null ? null : rig.animations.get(animation);
  if (animation !== null && !info) reject('NATIVE_ANIMATION_UNKNOWN', { animation });
  if (rig.baseIssues.length || info?.issues.length) reject('NATIVE_UNSUPPORTED_TRACK', { issues: info?.issues ?? rig.baseIssues });
  if (info && requireComplete) {
    const coverage = skin === 'default' ? rig.coverage.clips.find(item => item.animation === animation) : coverageFor(rig, info, skin);
    if (!coverage.supported) reject('NATIVE_ANIMATION_INCOMPLETE', { animation, missing: coverage.missing, unsupported: coverage.unsupportedTracks });
  }
  const time = loop && info?.duration > 0 ? timeSeconds % info.duration : timeSeconds, bones = [];
  if (slots !== null && (!Array.isArray(slots) || !slots.length || slots.some(slot => !rig.slotIndex.has(slot)))) reject('NATIVE_SLOT_PROJECTION_INVALID');
  if (slots !== null && [...rig.skins.values()].some(skin => Object.values(skin).some(attachments => Object.values(attachments).some(item => item.type === 'clipping')))) reject('NATIVE_CLIPPED_PROJECTION_UNSUPPORTED');
  const selectedSlots = slots === null ? null : new Set(slots);
  for (const setup of rig.data.bones) {
    const tracks = info?.source.bones?.[setup.name] ?? {}, translation = vectorTrack(tracks.translate, time), scale = vectorTrack(tracks.scale, time, 1), shear = vectorTrack(tracks.shear, time);
    const local = matrix(number(setup.x) + translation[0], number(setup.y) + translation[1], number(setup.rotation) + scalarTrack(tracks.rotate, time), number(setup.scaleX, 1) * scale[0], number(setup.scaleY, 1) * scale[1], number(setup.shearX) + shear[0], number(setup.shearY) + shear[1]);
    bones.push(setup.parent ? multiply(bones[rig.boneIndex.get(setup.parent)], local) : local);
  }
  const commands = []; let clip = null;
  for (const index of drawOrder(rig, info?.source.drawOrder, time)) {
    const slot = rig.data.slots[index], state = slotAt(rig, info, slot, skin, time), item = state.attachment;
    if (selectedSlots && !selectedSlots.has(slot.name)) continue;
    if (state.name && state.color[3] > 0) {
      if (!item) reject('NATIVE_ATTACHMENT_MISSING', { slot: slot.name, attachment: state.name });
      const type = item.type ?? 'region', bone = bones[rig.boneIndex.get(slot.bone)], tracks = attachmentTrack(info, skin, slot.name, state.name);
      if (type === 'clipping') {
        if (clip) reject('NATIVE_NESTED_CLIP_UNSUPPORTED');
        if (!Number.isSafeInteger(item.vertexCount) || item.vertexCount < 3 || item.end && !rig.slotIndex.has(item.end)) reject('NATIVE_CLIP_INVALID');
        clip = { vertices: worldVertices(item, tracks.deform, time, bone, bones, item.vertexCount), end: item.end ?? null };
      } else if (type === 'region' || type === 'mesh') {
        const color = state.color.map((value, channel) => clamp(value * rgba(item.color)[channel], 0, 1));
        if (color[3] === 0) { if (clip?.end === slot.name) clip = null; continue; }
        const name = regionName(item, state.name, tracks.sequence, time), region = rig.atlas.regions.get(name);
        if (!region) reject('NATIVE_REGION_MISSING', { animation, slot: slot.name, region: name, time });
        if (!region.asset) reject('NATIVE_PAGE_MISSING', { page: region.page });
        let vertices, uvs, triangles;
        if (type === 'region') {
          const w = number(item.width), h = number(item.height);
          if (w <= 0 || h <= 0) reject('NATIVE_REGION_SIZE');
          const transform = multiply(bone, matrix(number(item.x), number(item.y), number(item.rotation), number(item.scaleX, 1), number(item.scaleY, 1)));
          vertices = [-w / 2, -h / 2, w / 2, -h / 2, w / 2, h / 2, -w / 2, h / 2].flatMap((_, i, all) => i % 2 ? [] : point(transform, all[i], all[i + 1]));
          uvs = [0, 1, 1, 1, 1, 0, 0, 0]; triangles = [0, 1, 2, 2, 3, 0];
        } else {
          uvs = item.uvs; triangles = item.triangles;
          if (!Array.isArray(uvs) || uvs.length < 6 || uvs.length % 2 || !uvs.every(finite) || !Array.isArray(triangles) || triangles.length % 3 || triangles.some(i => !Number.isSafeInteger(i) || i < 0 || i >= uvs.length / 2)) reject('NATIVE_MESH_INVALID');
          vertices = worldVertices(item, tracks.deform, time, bone, bones, uvs.length / 2);
        }
        if (!vertices.every(finite)) reject('NATIVE_POSE_NONFINITE');
        commands.push({ slot: slot.name, attachment: state.name, type, region, color, blend: slot.blend ?? 'normal', vertices, uvs, triangles, clip: clip ? { vertices: clip.vertices.slice(), end: clip.end } : null });
      } else reject('NATIVE_ATTACHMENT_UNSUPPORTED', { type });
    }
    if (clip?.end === slot.name) clip = null;
  }
  const positions = commands.flatMap(command => command.vertices), xs = positions.filter((_, i) => i % 2 === 0), ys = positions.filter((_, i) => i % 2 === 1);
  return { id: rig.id, animation, skin, timeSeconds: time, durationSeconds: info?.duration ?? 0, bones, commands, slotProjection: slots,
    bounds: positions.length ? { x: Math.min(...xs), y: Math.min(...ys), width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) } : null,
    completeAnimationCoverage: animation === null || slots !== null ? false : rig.coverage.clips.find(item => item.animation === animation)?.supported ?? false };
}

function surface(width, height) {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(width, height);
  if (globalThis.document?.createElement) { const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height; return canvas; }
  reject('NATIVE_CANVAS_FACTORY_REQUIRED');
}
function drawRegion(context, texture, vertices) {
  // One affine image draw avoids an antialiased seam across a quad's diagonal.
  const x = vertices[6], y = vertices[7];
  context.save();
  context.transform((vertices[4] - x) / texture.width, (vertices[5] - y) / texture.width,
    (vertices[0] - x) / texture.height, (vertices[1] - y) / texture.height, x, y);
  context.drawImage(texture, 0, 0); context.restore();
}

/** Unified subpixel coverage for a mesh. Internal edges are owned by one triangle. */
function meshDeviceGeometry(context, command, maxRasterPixels) {
  const transform = context.getTransform(), m = [transform.a, transform.b, transform.c, transform.d, transform.e, transform.f];
  const vertices = command.vertices.flatMap((_, i, all) => i % 2 ? [] : point(m, all[i], all[i + 1]));
  const xs = vertices.filter((_, i) => i % 2 === 0), ys = vertices.filter((_, i) => i % 2 === 1);
  const left = Math.max(0, Math.floor(Math.min(...xs))), top = Math.max(0, Math.floor(Math.min(...ys)));
  const width = Math.min(context.canvas.width, Math.ceil(Math.max(...xs))) - left, height = Math.min(context.canvas.height, Math.ceil(Math.max(...ys))) - top;
  if (width <= 0 || height <= 0) return null;
  if (width * height > maxRasterPixels) reject('NATIVE_MESH_RASTER_BUDGET', { width, height });
  return { vertices, left, top, width, height };
}
function compositeMesh(context, canvas, { left, top, width, height }) {
  // The caller's alpha, blend and device-space Canvas clip stay in effect.
  context.save();
  try { context.setTransform(1, 0, 0, 1, 0, 0); context.drawImage(canvas, 0, 0, width, height, left, top, width, height); }
  finally { context.restore(); }
}
function rasterMesh(context, texture, command, sourcePixels, createSurface, geometry) {
  const { vertices, left, top, width, height } = geometry;
  const samples = new Float32Array(width * height * 16), sample = new Float64Array(4);
  const tw = texture.width, th = texture.height, data = sourcePixels.data;
  function texel(u, v) {
    const sx = clamp(u * tw - 0.5, 0, tw - 1), sy = clamp(v * th - 0.5, 0, th - 1), x0 = Math.floor(sx), y0 = Math.floor(sy), fx = sx - x0, fy = sy - y0;
    sample.fill(0);
    for (let iy = 0; iy < 2; iy++) for (let ix = 0; ix < 2; ix++) {
      const x = Math.min(tw - 1, x0 + ix), y = Math.min(th - 1, y0 + iy), at = (y * tw + x) * 4;
      const weight = (ix ? fx : 1 - fx) * (iy ? fy : 1 - fy), alpha = data[at + 3] / 255;
      for (let channel = 0; channel < 3; channel++) sample[channel] += data[at + channel] / 255 * alpha * weight;
      sample[3] += alpha * weight;
    }
  }
  const edge = (a, b, x, y) => (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]);
  const ownsEdge = (a, b) => b[1] < a[1] || b[1] === a[1] && b[0] > a[0];
  for (let at = 0; at < command.triangles.length; at += 3) {
    let indices = command.triangles.slice(at, at + 3), p = indices.map(i => [vertices[i * 2], vertices[i * 2 + 1]]);
    let area = edge(p[0], p[1], ...p[2]); if (Math.abs(area) < EPS) continue;
    if (area < 0) { [indices[1], indices[2]] = [indices[2], indices[1]]; [p[1], p[2]] = [p[2], p[1]]; area = -area; }
    const uv = indices.map(i => [command.uvs[i * 2], command.uvs[i * 2 + 1]]);
    const x0 = Math.max(0, Math.floor(Math.min(...p.map(v => v[0]))) - left), x1 = Math.min(width, Math.ceil(Math.max(...p.map(v => v[0]))) - left);
    const y0 = Math.max(0, Math.floor(Math.min(...p.map(v => v[1]))) - top), y1 = Math.min(height, Math.ceil(Math.max(...p.map(v => v[1]))) - top);
    const rules = [ownsEdge(p[1], p[2]), ownsEdge(p[2], p[0]), ownsEdge(p[0], p[1])];
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) for (let sub = 0; sub < 4; sub++) {
      const px = left + x + (sub % 2 ? 0.75 : 0.25), py = top + y + (sub > 1 ? 0.75 : 0.25);
      const e0 = edge(p[1], p[2], px, py), e1 = edge(p[2], p[0], px, py), e2 = edge(p[0], p[1], px, py);
      if (e0 < -EPS || e1 < -EPS || e2 < -EPS || Math.abs(e0) <= EPS && !rules[0] || Math.abs(e1) <= EPS && !rules[1] || Math.abs(e2) <= EPS && !rules[2]) continue;
      const a = e0 / area, b = e1 / area, c = e2 / area;
      texel(a * uv[0][0] + b * uv[1][0] + c * uv[2][0], a * uv[0][1] + b * uv[1][1] + c * uv[2][1]);
      const offset = ((y * width + x) * 4 + sub) * 4, remaining = 1 - sample[3];
      for (let channel = 0; channel < 4; channel++) samples[offset + channel] = sample[channel] + samples[offset + channel] * remaining;
    }
  }
  const canvas = createSurface(width, height), target = canvas.getContext('2d'), image = target.createImageData(width, height);
  for (let pixel = 0; pixel < width * height; pixel++) {
    sample.fill(0);
    for (let sub = 0; sub < 4; sub++) for (let channel = 0; channel < 4; channel++) sample[channel] += samples[(pixel * 4 + sub) * 4 + channel] / 4;
    if (sample[3] > 0) for (let channel = 0; channel < 3; channel++) image.data[pixel * 4 + channel] = Math.round(sample[channel] / sample[3] * 255);
    image.data[pixel * 4 + 3] = Math.round(sample[3] * 255);
  }
  target.putImageData(image, 0, 0);
  compositeMesh(context, canvas, geometry);
}

// One indexed draw gives the GPU ownership of internal edges. MSAA is required:
// without at least four samples this path falls back to the verified CPU raster.
function meshAccelerator(createSurface, reservePixels, releasePixels, stats) {
  let canvas, gl, program, vertexBuffer, indexBuffer, positionLocation, uvLocation, resolutionLocation;
  let allocated = 0, unavailable = null;
  const textures = new Set();
  function fail(reason) { unavailable = reason; stats.webglUnavailableReason = reason; return false; }
  function initialize() {
    if (unavailable) return false;
    if (gl) return !gl.isContextLost() || fail('context-lost');
    try {
      canvas = createSurface(1, 1);
      gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: true, preserveDrawingBuffer: true, depth: false, stencil: false });
      if (!gl?.getParameter || !gl?.createShader) { gl = null; return fail('webgl-unavailable'); }
      if (!gl.getContextAttributes()?.antialias || gl.getParameter(gl.SAMPLES) < 4) return fail('four-sample-antialias-unavailable');
      function shader(type, source) {
        const result = gl.createShader(type); gl.shaderSource(result, source); gl.compileShader(result);
        if (!gl.getShaderParameter(result, gl.COMPILE_STATUS)) { gl.deleteShader(result); throw new Error('shader-compile'); }
        return result;
      }
      const vs = shader(gl.VERTEX_SHADER, 'attribute vec2 position; attribute vec2 uv; uniform vec2 resolution; varying vec2 texcoord; void main(){gl_Position=vec4(position.x/resolution.x*2.0-1.0,1.0-position.y/resolution.y*2.0,0.0,1.0);texcoord=uv;}');
      const fs = shader(gl.FRAGMENT_SHADER, 'precision highp float; uniform sampler2D image; varying vec2 texcoord; void main(){gl_FragColor=texture2D(image,texcoord);}');
      program = gl.createProgram(); gl.attachShader(program, vs); gl.attachShader(program, fs); gl.linkProgram(program); gl.deleteShader(vs); gl.deleteShader(fs);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return fail('shader-link');
      vertexBuffer = gl.createBuffer(); indexBuffer = gl.createBuffer();
      positionLocation = gl.getAttribLocation(program, 'position'); uvLocation = gl.getAttribLocation(program, 'uv'); resolutionLocation = gl.getUniformLocation(program, 'resolution');
      gl.useProgram(program); gl.uniform1i(gl.getUniformLocation(program, 'image'), 0);
      gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      stats.webglSamples = gl.getParameter(gl.SAMPLES);
      return true;
    } catch { return fail('webgl-initialization-failed'); }
  }
  function dropTexture(entry) {
    if (!entry.gpuTexture) return;
    gl?.deleteTexture(entry.gpuTexture); textures.delete(entry); entry.gpuTexture = null;
    releasePixels(entry.gpuPixels); entry.gpuPixels = 0;
  }
  return {
    draw(context, entry, command, geometry) {
      if (!initialize() || command.vertices.length / 2 > 65536) return false;
      const { vertices, left, top, width, height } = geometry;
      const limit = gl.getParameter(gl.MAX_TEXTURE_SIZE);
      if (width > limit || height > limit || entry.canvas.width > limit || entry.canvas.height > limit) return false;
      // Reuse one modest drawing buffer. Growth is accounted against the same
      // retained-pixel budget as CPU canvases and uploaded GPU textures.
      let w = Math.ceil(Math.max(canvas.width, width) / 64) * 64, h = Math.ceil(Math.max(canvas.height, height) / 64) * 64;
      if (w * h > 1024 * 1024) { w = width; h = height; }
      const wanted = w * h;
      if (wanted !== allocated) {
        if (!reservePixels(wanted - allocated, entry)) return false;
        allocated = wanted;
        if (canvas.width !== w) canvas.width = w;
        if (canvas.height !== h) canvas.height = h;
      }
      try {
        if (!entry.gpuTexture) {
          const count = entry.canvas.width * entry.canvas.height;
          if (!reservePixels(count, entry)) return false;
          entry.gpuPixels = count; entry.gpuTexture = gl.createTexture(); textures.add(entry);
          gl.bindTexture(gl.TEXTURE_2D, entry.gpuTexture);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, entry.canvas);
          stats.webglTextureUploads++;
        } else gl.bindTexture(gl.TEXTURE_2D, entry.gpuTexture);
        const packed = new Float32Array(vertices.length * 2);
        for (let i = 0; i < vertices.length; i += 2) { const at = i * 2; packed[at] = vertices[i] - left; packed[at + 1] = vertices[i + 1] - top; packed[at + 2] = command.uvs[i]; packed[at + 3] = command.uvs[i + 1]; }
        gl.viewport(0, 0, canvas.width, canvas.height); gl.useProgram(program); gl.uniform2f(resolutionLocation, canvas.width, canvas.height);
        gl.bindBuffer(gl.ARRAY_BUFFER, vertexBuffer); gl.bufferData(gl.ARRAY_BUFFER, packed, gl.STREAM_DRAW);
        gl.enableVertexAttribArray(positionLocation); gl.vertexAttribPointer(positionLocation, 2, gl.FLOAT, false, 16, 0);
        gl.enableVertexAttribArray(uvLocation); gl.vertexAttribPointer(uvLocation, 2, gl.FLOAT, false, 16, 8);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuffer); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(command.triangles), gl.STREAM_DRAW);
        gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.drawElements(gl.TRIANGLES, command.triangles.length, gl.UNSIGNED_SHORT, 0);
        if (gl.isContextLost() || gl.getError() !== gl.NO_ERROR) return fail('webgl-draw-failed');
        compositeMesh(context, canvas, geometry); stats.webglMeshDraws++;
        return true;
      } catch { return fail('webgl-draw-failed'); }
      finally { if (!entry.retained) dropTexture(entry); }
    },
    dropTexture,
    clear() {
      for (const entry of [...textures]) dropTexture(entry);
      if (gl) { gl.deleteBuffer(vertexBuffer); gl.deleteBuffer(indexBuffer); gl.deleteProgram(program); gl.getExtension('WEBGL_lose_context')?.loseContext(); }
      releasePixels(allocated); allocated = 0; gl = null; canvas = null; unavailable = null;
    },
  };
}

/** Canvas implementation reuses the project's verified trim/rotation sprite path. */
export function createNativePoseRenderer({ images, createSurface = surface, createMeshSurface = createSurface, meshBackend = 'auto', maxCachedPixels = 4 * 1024 * 1024, maxRasterPixels = 1024 * 1024 } = {}) {
  if (!(images instanceof Map) || !Number.isSafeInteger(maxCachedPixels) || maxCachedPixels < 1) reject('NATIVE_IMAGE_MAP_REQUIRED');
  if (!Number.isSafeInteger(maxRasterPixels) || maxRasterPixels < 1) reject('NATIVE_RASTER_BUDGET_INVALID');
  if (!['auto', 'cpu'].includes(meshBackend)) reject('NATIVE_MESH_BACKEND_INVALID');
  const cache = new Map(), pixelsForTexture = new WeakMap(); let pixels = 0, accelerator;
  const stats = { cpuMeshDraws: 0, webglMeshDraws: 0, webglTextureUploads: 0, webglSamples: null, webglUnavailableReason: null };
  function evict(entry) { cache.delete(entry.key); entry.retained = false; pixels -= entry.pixels; accelerator?.dropTexture(entry); }
  function reserve(count, protectedEntry = null) {
    if (count < 0) { pixels += count; return true; }
    for (const entry of cache.values()) { if (pixels + count <= maxCachedPixels) break; if (entry !== protectedEntry) evict(entry); }
    if (pixels + count > maxCachedPixels) return false;
    pixels += count; return true;
  }
  if (meshBackend === 'auto') accelerator = meshAccelerator(createMeshSurface, reserve, count => { pixels -= count; }, stats);
  function textureFor(region, color) {
    const tint = color.slice(0, 3).map(value => Math.round(value * 255)), key = JSON.stringify([region.asset, region.name, tint]);
    if (cache.has(key)) { const value = cache.get(key); cache.delete(key); cache.set(key, value); return value; }
    const canvas = createSurface(region.sourceSize.w, region.sourceSize.h), context = canvas.getContext('2d');
    if (!context) reject('NATIVE_CANVAS_2D_REQUIRED');
    drawNativeSprite(context, { images, manifest: { sprites: { frame: region } } }, 'frame', 0, 0, canvas.width, canvas.height);
    if (tint.some(value => value !== 255)) {
      const image = context.getImageData(0, 0, canvas.width, canvas.height);
      for (let i = 0; i < image.data.length; i += 4) for (let channel = 0; channel < 3; channel++) image.data[i + channel] = Math.round(image.data[i + channel] * tint[channel] / 255);
      context.putImageData(image, 0, 0);
    }
    const size = canvas.width * canvas.height, entry = { key, canvas, pixels: size, retained: false, gpuTexture: null, gpuPixels: 0 };
    if (size <= maxCachedPixels && reserve(size)) { entry.retained = true; cache.set(key, entry); }
    return entry;
  }
  return {
    draw(context, pose, { transform = [1, 0, 0, -1, 0, 0], alpha = 1 } = {}) {
      if (!Array.isArray(transform) || transform.length !== 6 || !transform.every(finite) || !finite(alpha) || alpha < 0 || alpha > 1) reject('NATIVE_DRAW_TRANSFORM');
      // Resolve every required image before any visible draw: no partial frame.
      for (const command of pose.commands) {
        const image = images.get(command.region.asset);
        if (!image || !(image.naturalWidth > 0) || !(image.naturalHeight > 0)) reject('NATIVE_IMAGE_MISSING', { asset: command.region.asset });
        if (command.type === 'mesh' && (!context.getTransform || !context.setTransform)) reject('NATIVE_CANVAS_TRANSFORM_REQUIRED');
      }
      const textures = pose.commands.map(command => textureFor(command.region, command.color));
      context.save(); context.transform(...transform); const initialAlpha = context.globalAlpha;
      try {
        pose.commands.forEach((command, index) => {
          context.save(); context.globalAlpha = initialAlpha * alpha * command.color[3];
          try {
            context.globalCompositeOperation = { normal: 'source-over', additive: 'lighter', screen: 'screen', multiply: 'multiply' }[command.blend];
            if (command.clip) { context.beginPath(); const v = command.clip.vertices; context.moveTo(v[0], v[1]); for (let i = 2; i < v.length; i += 2) context.lineTo(v[i], v[i + 1]); context.closePath(); context.clip(); }
            const entry = textures[index], texture = entry.canvas;
            if (command.type === 'region') drawRegion(context, texture, command.vertices);
            else {
              const geometry = meshDeviceGeometry(context, command, maxRasterPixels);
              if (!geometry || accelerator?.draw(context, entry, command, geometry)) return;
              if (!pixelsForTexture.has(texture)) pixelsForTexture.set(texture, texture.getContext('2d').getImageData(0, 0, texture.width, texture.height));
              rasterMesh(context, texture, command, pixelsForTexture.get(texture), createSurface, geometry); stats.cpuMeshDraws++;
            }
          } finally { context.restore(); }
        });
      } finally { context.restore(); }
      return { attachments: pose.commands.length, triangles: pose.commands.reduce((n, command) => n + command.triangles.length / 3, 0) };
    },
    clear() { for (const entry of [...cache.values()]) evict(entry); accelerator?.clear(); pixels = 0; },
    get cachedPixels() { return pixels; },
    get diagnostics() { return { ...stats, cachedPixels: pixels, maxCachedPixels }; },
  };
}

export function nativeReceiptEventKey({ roundId, version, eventId, channel = 'main' } = {}) {
  if (![roundId, eventId, channel].every(value => typeof value === 'string' && value.length > 0 && value.length <= 180) || !Number.isSafeInteger(version) || version < 0) reject('NATIVE_RECEIPT_EVENT_REQUIRED');
  return JSON.stringify([roundId, version, eventId, channel]);
}

/** Deterministic presentation clock. Duplicate receipts cannot restart a reaction. */
export class NativeAnimationPlayer {
  constructor(rig, { clock = () => performance.now(), maxEventKeys = 4096 } = {}) {
    this.rig = rig; this.clock = clock; this.maxEventKeys = maxEventKeys; this.seen = new Map(); this.latestVersion = new Map(); this.active = true; this.current = null; this.lastNow = null;
  }
  now(value = this.clock()) { if (!finite(value) || this.lastNow !== null && value < this.lastNow) reject('NATIVE_CLOCK_REVERSED'); this.lastNow = value; return value; }
  play({ event, animation, loop = false, durationMs = null, now, requireComplete = true } = {}) {
    const key = nativeReceiptEventKey(event), signature = JSON.stringify([animation, loop, durationMs, requireComplete]), previous = this.seen.get(key);
    if (previous !== undefined) { if (previous !== signature) reject('NATIVE_EVENT_REUSED_DIFFERENTLY'); return false; }
    if ((this.latestVersion.get(event.roundId) ?? -1) > event.version) return false;
    const info = this.rig.animations.get(animation); if (!info) reject('NATIVE_ANIMATION_UNKNOWN', { animation });
    if (durationMs !== null && (!finite(durationMs) || durationMs <= 0 || info.duration <= 0)) reject('NATIVE_RETIME_INVALID');
    evaluateNativePose(this.rig, { animation, timeSeconds: 0, requireComplete });
    if (this.seen.size >= this.maxEventKeys) reject('NATIVE_EVENT_HISTORY_CAPACITY');
    const stamp = this.now(now); this.seen.set(key, signature); this.latestVersion.set(event.roundId, event.version);
    this.current = { key, animation, loop, requireComplete, elapsedMs: 0, stamp, rate: durationMs === null ? 1 : info.duration * 1000 / durationMs };
    return true;
  }
  elapsed(now) {
    const stamp = this.now(now), current = this.current;
    if (!current) return 0;
    if (this.active) current.elapsedMs += stamp - current.stamp;
    current.stamp = stamp; return current.elapsedMs;
  }
  sample(now) {
    const elapsed = this.elapsed(now);
    if (!this.current) return null;
    return evaluateNativePose(this.rig, { animation: this.current.animation, timeSeconds: elapsed * this.current.rate / 1000, loop: this.current.loop, requireComplete: this.current.requireComplete });
  }
  pause(now) { this.elapsed(now); this.active = false; }
  resume(now) { this.elapsed(now); this.active = true; }
  stop(now) { this.elapsed(now); this.current = null; }
  /** Clear only when the owning account/round session is explicitly disposed. */
  dispose() { this.current = null; this.seen.clear(); this.latestVersion.clear(); this.active = false; }
}

/** Presentation only: never returns/enables a financial allowed_action. */
export function planNativeCashoutWindow({ phase, cashout_window = null, serverNowMs } = {}) {
  if (cashout_window === null || cashout_window === undefined) return { mode: 'idle', reason: 'NO_EXPLICIT_WINDOW', nativeTimeSeconds: 0 };
  const timestamp = value => Number.isSafeInteger(value) && value >= 0;
  if (phase !== 'running' || !timestamp(serverNowMs) || typeof cashout_window !== 'object' || Array.isArray(cashout_window) || Object.keys(cashout_window).sort().join(',') !== 'closes_at,opens_at') reject('NATIVE_CASHOUT_WINDOW_INVALID');
  const { opens_at, closes_at } = cashout_window;
  if (!timestamp(opens_at) || !timestamp(closes_at) || closes_at <= opens_at) reject('NATIVE_CASHOUT_WINDOW_INVALID');
  const opens = opens_at, closes = closes_at;
  if (serverNowMs < opens) return { mode: 'idle', reason: 'WINDOW_NOT_OPEN', nativeTimeSeconds: 0 };
  if (serverNowMs >= closes) return { mode: 'idle', reason: 'WINDOW_CLOSED', nativeTimeSeconds: 0 };
  return { mode: 'window', remainingMs: closes - serverNowMs, opensAtMs: opens, closesAtMs: closes, nativeAnimation: 'Loader_Frame', nominalDurationSeconds: 2,
    note: 'Retiming input only. The pinned Loader_Frame has missing declared regions and must pass its own coverage gate before full playback.' };
}

/** The actually present native first-frame liquid/reflections remains available. */
export function nativeFooterIdle(rig) {
  // The observed idle composition is these three native layers, rather than all
  // win-particle slots in the exported skeleton. This is explicitly a projection.
  return evaluateNativePose(rig, { animation: 'Loader_Frame', timeSeconds: 0, requireComplete: false,
    slots: ['New_loader_liqued', 'Reflections', 'Frame'] });
}
