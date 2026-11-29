// Lossless restoration of the separately pinned15-page PopX pomegranate set.
// Validate every archive and existing target before creating any output file.
import { readFile, writeFile, mkdir, lstat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

const here = path.dirname(fileURLToPath(import.meta.url));
const MANIFEST_PATH = 'animation-assets/manifest.json';
const MANIFEST_SHA256 = 'da028931c2c582b00e4eebdb6c910c7529fd1851ae215bd98c5537b1dce9fffe';
const MANIFEST_BYTES = 13240;
const ASSET_BYTES = 1813556;
const MAXIMUM_PART_BYTES = 1800000;
const expectedPaths = [MANIFEST_PATH, ...Array.from({ length: 15 }, (_, index) => `animation-assets/pomegranate-page-${String(index + 1).padStart(2, '0')}.png`)];
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const check = (condition, code) => { if (!condition) throw Error(code); };
const validHash = value => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);
const validBytes = value => Number.isSafeInteger(value) && value > 0;

async function metadata(target) {
  try { return await lstat(target); } catch (error) { if (error.code === 'ENOENT') return null; throw error; }
}
function assertDirectory(info, name) {
  check(info === null || info.isDirectory() && !info.isSymbolicLink(), 'CHECKPOINT_DIRECTORY_TYPE:' + name);
}
function assertFile(info, name) {
  check(info === null || info.isFile() && !info.isSymbolicLink(), 'CHECKPOINT_FILE_TYPE:' + name);
}

export async function restoreAnimationArchive({ archiveDirectory = here, outputDirectory = path.resolve(here, '../..') } = {}) {
  const archive = path.resolve(archiveDirectory), output = path.resolve(outputDirectory);
  const index = JSON.parse(await readFile(path.join(archive, 'index.json'), 'utf8'));
  check(index.schema === 'zplay/popx-animation-checkpoint/v1' && index.assetFiles === 15 && index.fileCount === 16 && index.productionTransactions === 0, 'CHECKPOINT_IDENTITY');
  check(index.manifest?.path === MANIFEST_PATH && index.manifest.bytes === MANIFEST_BYTES && index.manifest.sha256 === MANIFEST_SHA256, 'CHECKPOINT_MANIFEST_IDENTITY');
  check(index.rawAssetBytes === ASSET_BYTES && index.rawBytes === ASSET_BYTES + MANIFEST_BYTES && index.maximumPartBytes === MAXIMUM_PART_BYTES, 'CHECKPOINT_BYTE_TOTALS');
  check(Array.isArray(index.files) && index.files.length === expectedPaths.length && Array.isArray(index.parts) && index.parts.length === 2, 'CHECKPOINT_INVENTORY');
  const pins = new Map();
  for (const pin of index.files) {
    check(expectedPaths.includes(pin.path) && !pins.has(pin.path) && validHash(pin.sha256) && validBytes(pin.bytes), 'CHECKPOINT_FILE_PIN');
    pins.set(pin.path, pin);
  }
  check(expectedPaths.every(name => pins.has(name)), 'CHECKPOINT_FILE_SET');
  const files = new Map();
  for (let number = 0; number < index.parts.length; number++) {
    const pin = index.parts[number], partName = `pomegranate-part-${String(number + 1).padStart(2, '0')}.json`;
    check(pin.file === partName && validHash(pin.sha256) && validBytes(pin.bytes) && pin.bytes <= MAXIMUM_PART_BYTES, 'CHECKPOINT_PART_PIN');
    const partBytes = await readFile(path.join(archive, partName));
    check(partBytes.length === pin.bytes && digest(partBytes) === pin.sha256, 'CHECKPOINT_PART_CHANGED:' + partName);
    const part = JSON.parse(partBytes);
    check(part.schema === 'zplay/popx-animation-media-part/v1' && part.part === number + 1 && part.parts === index.parts.length && part.manifestSha256 === MANIFEST_SHA256 && Array.isArray(part.files), 'CHECKPOINT_PART_IDENTITY');
    for (const file of part.files) {
      const expected = pins.get(file.path);
      check(expected && !files.has(file.path) && file.encoding === 'base64' && typeof file.base64 === 'string', 'CHECKPOINT_PART_FILE');
      check(file.bytes === expected.bytes && file.sha256 === expected.sha256 && file.mime === expected.mime, 'CHECKPOINT_PART_FILE_PIN');
      const bytes = Buffer.from(file.base64, 'base64');
      check(bytes.length === expected.bytes && digest(bytes) === expected.sha256 && bytes.toString('base64') === file.base64, 'CHECKPOINT_PAYLOAD_CHANGED:' + file.path);
      files.set(file.path, { pin: expected, bytes });
    }
  }
  check(files.size === expectedPaths.length && expectedPaths.every(name => files.has(name)), 'CHECKPOINT_PAYLOAD_SET');
  const manifestFile = files.get(MANIFEST_PATH);
  check(manifestFile.bytes.length === MANIFEST_BYTES && digest(manifestFile.bytes) === MANIFEST_SHA256 && manifestFile.pin.mime === 'application/json', 'CHECKPOINT_MANIFEST_CHANGED');
  const manifest = JSON.parse(manifestFile.bytes);
  check(manifest.schema === 'zplay/popx-animation-assets/v1' && manifest.game === 'PopX' && manifest.productionCommands === 0 && manifest.totalBytes === ASSET_BYTES && manifest.assets.length === 15, 'CHECKPOINT_SOURCE_IDENTITY');
  const manifestPaths = new Set();
  for (const asset of manifest.assets) {
    check(expectedPaths.includes(asset.file) && asset.file !== MANIFEST_PATH && !manifestPaths.has(asset.file), 'CHECKPOINT_SOURCE_PATH');
    manifestPaths.add(asset.file);
    const file = files.get(asset.file);
    check(file && file.pin.bytes === asset.bytes && file.pin.sha256 === asset.sha256 && file.pin.mime === 'image/png' && asset.mime === 'image/png' && asset.status === 200, 'CHECKPOINT_SOURCE_ASSET');
    const bytes = file.bytes;
    check(bytes.length >= 24 && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) && bytes.toString('ascii', 12, 16) === 'IHDR', 'CHECKPOINT_PNG_HEADER');
    check(bytes.readUInt32BE(16) === asset.width && bytes.readUInt32BE(20) === asset.height && file.pin.width === asset.width && file.pin.height === asset.height, 'CHECKPOINT_PNG_SIZE');
  }
  check([...files.values()].reduce((sum, file) => sum + file.bytes.length, 0) === index.rawBytes, 'CHECKPOINT_PAYLOAD_BYTES');

  // All archive bytes are now verified. Check every existing destination before
  // the first mkdir/write, refusing mismatches instead of replacing them.
  assertDirectory(await metadata(output), output);
  const assetDirectory = path.join(output, 'animation-assets');
  assertDirectory(await metadata(assetDirectory), 'animation-assets');
  const pending = [];
  for (const name of expectedPaths) {
    const target = path.join(output, name), info = await metadata(target), file = files.get(name);
    assertFile(info, name);
    if (info) check((await readFile(target)).equals(file.bytes), 'CHECKPOINT_EXISTING_MISMATCH:' + name);
    pending.push({ target, bytes: file.bytes, exists: info !== null });
  }
  await mkdir(assetDirectory, { recursive: true });
  for (const file of pending) if (!file.exists) await writeFile(file.target, file.bytes, { flag: 'wx' });
  return { verified: pending.length, assets: 15, restored: pending.filter(file => !file.exists).length, assetBytes: ASSET_BYTES, manifestBytes: MANIFEST_BYTES, bytes: index.rawBytes, manifestSha256: MANIFEST_SHA256 };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  check(args.length === 0 || args.length === 2 && args[0] === '--output', 'Usage: node restore.mjs [--output /path/to/popx-root]');
  console.log(JSON.stringify(await restoreAnimationArchive(args.length ? { outputDirectory: args[1] } : {})));
}
