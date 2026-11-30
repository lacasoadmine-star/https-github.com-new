// Package only this game's pinned native data and textures. Provider application
// JavaScript is never part of the runtime bundle.
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { basename, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const need = (condition, code) => { if (!condition) throw Error(code); };

export async function buildNativeAnimationArt(directory = here) {
  const baseBytes = await readFile(resolve(directory, 'native-art.json'));
  const manifest = JSON.parse(baseBytes);
  need(manifest.schema === 'zplay/popx-native-art/v1' && manifest.game_id === 'zplay72_popx_v1', 'POPX_ANIMATION_BASE');
  const base = JSON.parse(await readFile(resolve(directory, 'asset-collection.json'), 'utf8'));
  const supplement = JSON.parse(await readFile(resolve(directory, 'animation-assets/manifest.json'), 'utf8'));
  need(base.sourceScriptsIncluded === false && base.productionTransactions === 0 && supplement.productionCommands === 0, 'POPX_ANIMATION_PROVENANCE');
  const pins = [...base.assets, ...supplement.assets];
  const used = new Set(manifest.assets.map(asset => asset.file));
  async function use(pin, kind) {
    need(pin?.status === 200 && /^(assets|animation-assets)\/[a-zA-Z0-9._-]+$/.test(pin.file), 'POPX_ANIMATION_PIN');
    const bytes = await readFile(resolve(directory, pin.file));
    need(bytes.length === pin.bytes && sha(bytes) === pin.sha256, 'POPX_ANIMATION_BYTES:' + pin.file);
    const name = basename(pin.file);
    if (!used.has(pin.file)) {
      need(!manifest.assets.some(asset => asset.name === name), 'POPX_ANIMATION_NAME_COLLISION');
      manifest.assets.push({ name, file: pin.file, kind, bytes: pin.bytes, sha256: pin.sha256,
        contentType: kind === 'data' ? (pin.file.endsWith('.json') ? 'application/json' : 'text/plain; charset=utf-8') : 'image/png',
        ...(kind === 'image' ? { width: pin.image?.width ?? pin.width, height: pin.image?.height ?? pin.height } : {}), sourceURL: pin.url });
      used.add(pin.file);
    }
    return name;
  }
  const definitions = [
    ['symbols', 'spines-popx-symbols-the-sugar-x'],
    ['footer', 'spines-loader-popx_ui'],
    ['multiplier', 'spines-multiplier-multiplier'],
    ['roundLoader', 'spines-roundloader-loader'],
    ['logo', 'spines-logo-logo'],
    ['pomegranate', 'spines-popx-pomegranate-the-sugar-x'],
  ];
  const rigs = [];
  for (const [id, stem] of definitions) {
    const skeletonPin = pins.find(pin => pin.file === 'assets/' + stem + '.json');
    const atlasPin = pins.find(pin => pin.file === 'assets/' + stem + '.atlas');
    const skeleton = await use(skeletonPin, 'data'), atlas = await use(atlasPin, 'data');
    const text = await readFile(resolve(directory, atlasPin.file), 'utf8'), pages = {};
    const lines = text.split(/\r?\n/);
    for (let index = 0; index < lines.length - 1; index++) {
      const page = lines[index].trim();
      if (!/\.png$/i.test(page) || !/^size:/.test(lines[index + 1].trim())) continue;
      const publicURL = new URL(page, atlasPin.url).href;
      const pin = pins.find(item => new URL(item.url).href === publicURL);
      need(pin, 'POPX_ANIMATION_ATLAS_PAGE:' + id + ':' + page);
      pages[page] = await use(pin, 'image');
    }
    need(Object.keys(pages).length > 0, 'POPX_ANIMATION_EMPTY_ATLAS');
    rigs.push({ id, skeleton, atlas, pages });
  }
  manifest.animationData = {
    schema: 'zplay/popx-native-animation-data/v1',
    baseArtSha256: sha(baseBytes),
    rigs,
    interpretation: 'Native authored presentation only. Outcome, ticket permissions and money remain authoritative server facts.',
  };
  const placement = JSON.parse(await readFile(resolve(directory, 'reference-evidence/native-spine-placement-20261129.json'), 'utf8'));
  need(placement.source.allPinsMatch === true && placement.defaultTweaks.length === 11, 'POPX_NATIVE_PLACEMENT_SOURCE');
  manifest.animationData.placement = { sourceSha256: placement.source.sha256,
    symbolFill: placement.constants.symbolFill, offsetX: placement.constants.offsetX, offsetY: placement.constants.offsetY,
    tunedAtBoardWidth: placement.constants.tunedAtBoardWidth, tweaks: placement.defaultTweaks,
    reference: 'reference-evidence/native-spine-placement-20261129.json' };
  const cellBytes = await readFile(resolve(directory, 'reference-evidence/native-mobile-cell-metrics-20261129.json'));
  const measurement = JSON.parse(cellBytes).measurement;
  const cell = (column, row) => measurement.cells.find(value => value.column === column && value.row === row)?.values;
  const first = cell(0, 0), right = cell(1, 0), below = cell(0, 1), last = cell(5, 4);
  need(measurement.trueBoardReady && measurement.viewport.width === 390 && measurement.viewport.height === 844
    && measurement.spineTweaks.ownKeyCount === 0 && first && right && below && last, 'POPX_NATIVE_CELL_REFERENCE');
  const stepX = right.cx - first.cx, stepY = below.cy - first.cy;
  need([stepX, stepY, first.box, measurement.board.rect.width].every(value => Number.isFinite(value) && value > 0)
    && Math.abs(first.cx + stepX * 5 - last.cx) < 1e-8
    && Math.abs(first.cy + stepY * 4 - last.cy) < 1e-8
    && measurement.cells.every(value => value.values.box === first.box), 'POPX_NATIVE_CELL_GRID');
  manifest.animationData.cellReference = {
    referenceSha256: sha(cellBytes), referenceBoardWidth: measurement.board.rect.width,
    firstCenterX: first.cx, firstCenterY: first.cy, stepX, stepY, box: first.box,
    viewport: measurement.viewport, reference: 'reference-evidence/native-mobile-cell-metrics-20261129.json',
    coordinateSpace: 'Board-local CSS coordinates; measured centers already include the native symbol nudge. Canvas headroom is not another cell offset.',
    adaptation: 'Dedicated renderer scales this observed phone grid with its own board width. Other viewport parity is not inferred from this measurement.',
  };
  manifest.status = 'NATIVE_ANIMATION_CANDIDATE_REQUIRES_BROWSER_ACCEPTANCE';
  const output = resolve(directory, 'native-animated-art.json');
  const data = JSON.stringify(manifest, null, 2) + '\n';
  await writeFile(output, data);
  return { output, rigs: rigs.length, assets: manifest.assets.length,
    bytes: manifest.assets.reduce((total, asset) => total + asset.bytes, 0), manifestSha256: sha(Buffer.from(data)) };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) console.log(JSON.stringify(await buildNativeAnimationArt()));
