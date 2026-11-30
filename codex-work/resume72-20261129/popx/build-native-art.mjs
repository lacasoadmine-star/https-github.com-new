import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { dirname, basename, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const hash = bytes => createHash('sha256').update(bytes).digest('hex');

/** Convert current public Spine atlas metadata, retaining trim and 90° storage. */
export function parseNativeAtlas(text, pages, prefix) {
  const sprites = {}; let page = null, name = null, properties = {};
  function finish() {
    if (!name) return;
    const values = properties.bounds?.split(',').map(Number), offsets = properties.offsets?.split(',').map(Number);
    if (!values || values.length !== 4 || values.some(value => !Number.isFinite(value))) throw Error('POPX_ATLAS_BOUNDS:' + name);
    const [x, y, w, h] = values, rotation = properties.rotate === '90' || properties.rotate === 'true' ? 90 : 0;
    if (properties.rotate && !['90', 'true', 'false', '0'].includes(properties.rotate)) throw Error('POPX_ATLAS_ROTATION:' + name);
    const [ox, oy, ow, oh] = offsets ?? [0, 0, w, h];
    sprites[prefix + name] = { asset: page, frame: { x, y, w: rotation ? h : w, h: rotation ? w : h }, rotation,
      sourceSize: { w: ow, h: oh }, spriteSourceSize: { x: ox, y: oh - oy - h, w, h } };
    name = null; properties = {};
  }
  const lines = text.split(/\r?\n/);
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index].trim(); if (!line) { finish(); continue; }
    if (!line.includes(':')) {
      finish();
      if (/\.png$/i.test(line) && /^size:/.test(lines[index + 1]?.trim() ?? '')) { page = pages[line]; if (!page) throw Error('POPX_ATLAS_PAGE:' + line); }
      else { if (!page) throw Error('POPX_ATLAS_WITHOUT_PAGE'); name = line; }
    } else if (name) { const at = line.indexOf(':'); properties[line.slice(0, at)] = line.slice(at + 1); }
  }
  finish(); return sprites;
}

export async function buildNativeArt(directory = root) {
  const collectionBytes = await readFile(resolve(directory, 'asset-collection.json'));
  const collection = JSON.parse(collectionBytes), index = new Map(collection.assets.map(asset => [basename(asset.file), asset]));
  const assets = [], sprites = {}, used = new Set();
  async function use(name, kind = 'image', extra = {}) {
    if (used.has(name)) return name;
    const pin = index.get(name); if (!pin || pin.status !== 200) throw Error('POPX_REQUIRED_NATIVE_ASSET:' + name);
    const bytes = await readFile(resolve(directory, pin.file));
    if (bytes.length !== pin.bytes || hash(bytes) !== pin.sha256) throw Error('POPX_NATIVE_PIN_MISMATCH:' + name);
    used.add(name); assets.push({ name, file: pin.file, kind, bytes: pin.bytes, sha256: pin.sha256, contentType: pin.type, ...(pin.image ? pin.image : {}), sourceURL: pin.url, ...extra });
    if (kind === 'image' && pin.image) sprites[name] = { asset: name, sourceSize: { w: pin.image.width, h: pin.image.height } };
    return name;
  }
  for (const file of ['new-board-boardpc.png', 'new-bgdesk.png', 'new-webp-bg.png', 'new-board-pomegranate.png', 'new-board-multi.png', 'new-board-nopop.png', 'spines-logo-logo.png', 'spines-loader-popx_ui.png', 'spines-loader-popx_ui_2.png']) await use(file);
  const ordinaryNames = ['blueberry', 'raspberry', 'orange', 'kiwi', 'heart', 'cylinder', 'cube', 'star', 'flower'];
  const symbols = {};
  for (let number = 0; number <= 10; number++) {
    const name = await use(`new-board-${number}.png`);
    if (number < 9) symbols['popx_' + ordinaryNames[number]] = { role: 'ordinary', sprite: name, nativeIndex: number, provenance: { source: 'native-media-roles.json', role: ordinaryNames[number] } };
  }
  symbols.popx_multiplier_coin = { role: 'multiplier_coin', lowSprite: 'new-board-10.png', highSprite: 'new-board-9.png', highAtBps: 500000, scale: 1.2,
    provenance: { source: 'native-media-roles.json', role: 'multiplier coin: red below50x, white/red at or above50x' } };
  const numberGlyphs = {};
  for (const digit of ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', '.', 'x']) numberGlyphs[digit] = await use(`new-numbers-${digit === '.' ? 'dot' : digit}w.png`);
  const uiNames = { 'gold-texture': 'new-buttons-glass-tex-gold.png', 'gold-glow': 'new-buttons-glass-glow-gold-90.svg', 'red-texture': 'new-buttons-glass-tex-red.png', 'red-glow': 'new-buttons-glass-glow-red-90.svg', 'green-texture': 'new-buttons-glass-tex-green.png', 'green-glow': 'new-buttons-glass-glow-green-90.svg', 'toggle-candy': 'new-buttons-toggle-candy.png', option: 'new-buttons-cube.png', 'option-active': 'new-buttons-cubeactive.png', start: 'new-buttons-start.png', stop: 'new-buttons-stop.png' };
  for (const file of Object.values(uiNames)) await use(file);
  await use('fonts-new-roboto-roboto-black.ttf', 'font', { family: 'PopX Black', fontWeight: '900' });
  await use('fonts-google-ucc73fwrk3iltehus_nvmrmxcp50sjia1zl7.woff2', 'font', { family: 'PopX Inter', fontWeight: '100 900' });
  const audioSource = JSON.parse(await readFile(resolve(directory, 'asset-source-index.json'), 'utf8')).audio;
  const audio = {}, soundRoles = { music: 'Background', cascade: 'GravityDrop', burst: 'SymbolBurst1', cashout: 'CashOut', tap: 'ClickSound', bet: 'BetUpdate', accepted: 'UIPlaceBet', collect: 'UICollect', checkboxOn: 'CheckboxOn', checkboxOff: 'CheckboxOff', error: 'UIError', noPop: 'NoPop' };
  for (const [role, id] of Object.entries(soundRoles)) {
    const source = audioSource.find(item => item.id === id), pin = collection.assets.find(item => item.url === source?.url);
    if (!source || !pin) throw Error('POPX_NATIVE_AUDIO_MAPPING:' + id);
    const asset = await use(basename(pin.file), 'audio'); audio[role] = { asset, gain: source.volume, sourceEventId: id };
  }
  const atlasPins = ['spines-logo-logo.atlas', 'spines-loader-popx_ui.atlas'];
  for (const name of atlasPins) { const pin = index.get(name), bytes = await readFile(resolve(directory, pin.file)); if (bytes.length !== pin.bytes || hash(bytes) !== pin.sha256) throw Error('POPX_ATLAS_PIN'); }
  Object.assign(sprites, parseNativeAtlas(await readFile(resolve(directory, 'assets/spines-logo-logo.atlas'), 'utf8'), { 'Logo.png': 'spines-logo-logo.png' }, 'logo-'));
  Object.assign(sprites, parseNativeAtlas(await readFile(resolve(directory, 'assets/spines-loader-popx_ui.atlas'), 'utf8'), { 'Popx_UI.png': 'spines-loader-popx_ui.png', 'Popx_UI_2.png': 'spines-loader-popx_ui_2.png' }, 'ui-'));
  // Native DECOR uses a836px coordinate base even though the board PNG is1016px.
  const decorationScale = 1016 / 836, frameTop = 100 * decorationScale;
  const footerX = 508, footerY = frameTop + 860 * .93, footerScale = 1.15;
  const liquidFrames = Object.keys(sprites).filter(name => /^ui-Popx_UI-Loader_Liqued_\d{2}$/.test(name)).sort();
  if (liquidFrames.length !== 56 || liquidFrames.some((name, number) => name !== 'ui-Popx_UI-Loader_Liqued_' + String(number).padStart(2, '0'))) throw Error('POPX_NATIVE_LIQUID_SEQUENCE');
  const retainedSprites = new Set([...assets.filter(asset => asset.kind === 'image').map(asset => asset.name), ...liquidFrames, 'ui-Frame', 'ui-Reflections', ...['Crown_Back', 'PopX', 'Splash 3', 'Splash 2', 'Splash 1', 'Crown'].map(name => 'logo-' + name)]);
  for (const name of Object.keys(sprites)) if (!retainedSprites.has(name)) delete sprites[name];
  const manifest = {
    schema: 'zplay/popx-native-art/v1', game_id: 'zplay72_popx_v1', sourceCollectionSha256: hash(collectionBytes),
    status: 'DEDICATED_PRESENTATION_SOURCE_BACKEND_AUTHORITY_REQUIRED', assets, sprites, symbols, audio,
    layout: {
      design: { w: 1016, h: frameTop + 860 }, background: { desktop: 'new-bgdesk.png', portrait: 'new-webp-bg.png' },
      frame: { sprite: 'new-board-boardpc.png', x: 0, y: frameTop, w: 1016, h: 860 },
      grid: { x: 1016 * .041, y: frameTop + 860 * .119, w: 1016 * (1 - .041 - .042), h: 860 * (1 - .119 - .148) }, symbolNudgeCSS: 3,
      back: [{ sprite: 'new-board-pomegranate.png', x: 62 * decorationScale, y: frameTop - 12 * decorationScale, w: 127 * .95 * decorationScale, h: 103 * .95 * decorationScale }, { sprite: 'new-board-multi.png', x: 1016 - (206 + 15) * decorationScale, y: frameTop - 85 * decorationScale, w: 206 * decorationScale, h: 159 * decorationScale }],
      front: [
        { sprite: liquidFrames[0], x: footerX + (3.96 - 441 / 2) * footerScale, y: footerY + (-2.13 - 171 / 2) * footerScale, w: 441 * footerScale, h: 171 * footerScale },
        { sprite: 'ui-Reflections', x: footerX + (1.5 - 359 / 2) * footerScale, y: footerY + (2 - 89 / 2) * footerScale, w: 359 * footerScale, h: 89 * footerScale },
        { sprite: 'ui-Frame', x: footerX - 384 / 2 * footerScale, y: footerY - 115 / 2 * footerScale, w: 384 * footerScale, h: 115 * footerScale },
      ],
      footerSequence: { nativeAnimation: 'Loader_Frame', mode: 'once', delaySeconds: .0333, frames: liquidFrames, state: 'hold-full-until-explicit-server-window' },
      animation: { popMs: 140, fallMs: 300 }, numberGlyphs,
      multiplier: { x: 508, y: footerY - 1, height: 860 * .07, maxWidth: 390 },
      stageMultiplier: { x: 508, y: frameTop + 860 * .075, height: 860 * .06, maxWidth: 390 },
      noPop: { sprite: 'new-board-nopop.png', x: 382.5, y: footerY - 52.5, w: 251, h: 105 },
      logo: { w: 458, h: 271, layers: [
        { sprite: 'logo-Crown_Back', x: 110.01, y: 52, w: 49, h: 17 }, { sprite: 'logo-PopX', x: 0, y: 0, w: 443, h: 271 },
        { sprite: 'logo-Splash 3', x: 440, y: 174.99, w: 18, h: 19 }, { sprite: 'logo-Splash 2', x: 412, y: 151, w: 36, h: 23 }, { sprite: 'logo-Splash 1', x: 409, y: 117.99, w: 43, h: 37 }, { sprite: 'logo-Crown', x: 107.01, y: 8.55, w: 71, h: 64 },
      ] }, ui: uiNames,
      provenance: { grid: 'current public PopX visual configuration INSET ratios and+3 CSSpx symbol nudge', symbolSizing: 'current public PNG fallback: PAD_FRAC=.04,H_GAP=.06; box=min(cellW*.88-2*pad,cellH-2*pad); box/max(imageW,imageH)*1.35; multiplier coins additionally1.2', readouts: 'current public READOUT center and height ratios', logo: 'current native Logo.json setup-pose positions and Logo.atlas offsets', decorations: 'current public DECOR:836px base,100px headroom; left62,-12 scale.95; right inset15,y-85 scale1', animation: 'own transition choreography from validated server movement; not provider timing or outcome mathematics', footerSequence: 'Native idle uses poseFirstFrame then stop/render. Loader_Frame is once, not a loop. Liquid00 is the full default; Reflections retains its native setup offset. The wire does not identify a global cashout-window duration, so no drain is inferred from a generic next_event_at. The atlas contains56 verified frames00..55; JSON declares60. Full Spine timeline parity is not claimed.' },
    },
    integrationGaps: ['The retained11 ordinary-group single-player evaluator does not implement9 ordinary groups plus multiplier coins.', 'Production mounting requires the separate native shared-round authority, canonical account/wallet composition and installed model pins.', 'Candidate viewport/audio/controls browser verification remains required; source/artifact checks do not mark DONE.'],
  };
  await writeFile(resolve(directory, 'native-art.json'), JSON.stringify(manifest, null, 2) + '\n');
  return { assets: assets.length, bytes: assets.reduce((total, asset) => total + asset.bytes, 0), ordinarySymbols: ordinaryNames.length, coinRoles: 1, sprites: Object.keys(sprites).length, output: resolve(directory, 'native-art.json') };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) console.log(JSON.stringify(await buildNativeArt(process.argv[2] ? resolve(process.argv[2]) : root)));
