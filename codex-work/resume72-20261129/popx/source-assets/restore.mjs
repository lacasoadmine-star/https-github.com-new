// Lossless restoration of the pinned public PopX assets saved in this checkpoint.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
const here = path.dirname(fileURLToPath(import.meta.url)), root = path.dirname(here);
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const check = (ok, message) => { if (!ok) throw Error(message); };
const index = JSON.parse(await readFile(path.join(here, 'index.json'), 'utf8'));
check(index.schema === 'zplay/popx-media-checkpoint/v1' && index.files === 153 && index.productionTransactions === 0, 'CHECKPOINT_IDENTITY');
check(digest(await readFile(path.join(root, 'asset-collection.json'))) === index.collectionSha256, 'COLLECTION_CHANGED');
const parts = [];
for (let i = 0; i < index.parts.length; i++) {
  const pin = index.parts[i]; check(/^native-media-\d{2}\.json$/.test(pin.file), 'PART_PATH');
  const bytes = await readFile(path.join(here, pin.file)); check(bytes.length === pin.bytes && digest(bytes) === pin.sha256, 'PART_PIN');
  const part = JSON.parse(bytes); check(part.schema === 'zplay/gzip-media-part/v1' && part.index === i && part.parts === index.parts.length, 'PART_ORDER');
  const packed = Buffer.from(part.base64, 'base64'); check(packed.length === part.bytes && digest(packed) === part.sha256 && packed.toString('base64') === part.base64, 'PART_PAYLOAD'); parts.push(packed);
}
const packed = Buffer.concat(parts); check(packed.length === index.gzipBytes && digest(packed) === index.gzipSha256, 'GZIP_PIN');
const payload = gunzipSync(packed, { maxOutputLength: index.payloadBytes }); check(payload.length === index.payloadBytes && digest(payload) === index.payloadSha256, 'PAYLOAD_PIN');
const data = JSON.parse(payload); check(data.schema === 'zplay/popx-public-media/v1' && data.files.length === index.files, 'PAYLOAD_IDENTITY');
const checked = [], names = new Set();
for (const file of data.files) {
  check(/^assets\/[A-Za-z0-9._-]+$/.test(file.path) && !names.has(file.path), 'ASSET_PATH'); names.add(file.path);
  const bytes = Buffer.from(file.base64, 'base64'); check(bytes.length === file.bytes && digest(bytes) === file.sha256 && bytes.toString('base64') === file.base64, 'ASSET_PIN');
  const target = path.join(root, file.path); let exists = false;
  try { const old = await readFile(target); check(old.equals(bytes), 'EXISTING_ASSET_DIFFERS:' + file.path); exists = true; } catch (error) { if (error.code !== 'ENOENT') throw error; }
  checked.push({ target, bytes, exists });
}
check(checked.reduce((sum, file) => sum + file.bytes.length, 0) === index.rawBytes, 'ASSET_BYTES');
await mkdir(path.join(root, 'assets'), { recursive: true });
for (const file of checked) if (!file.exists) await writeFile(file.target, file.bytes, { flag: 'wx' });
console.log(JSON.stringify({ verified: checked.length, restored: checked.filter(file => !file.exists).length, bytes: index.rawBytes }));
