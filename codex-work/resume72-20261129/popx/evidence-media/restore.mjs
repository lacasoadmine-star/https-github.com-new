// Verify every part and image before writing any missing original evidence file.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import assert from 'node:assert/strict';
const here = path.dirname(fileURLToPath(import.meta.url)), root = path.resolve(here, '..');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const index = JSON.parse(await readFile(path.join(here, 'index.json'), 'utf8'));
assert.equal(index.schema, 'zplay/popx-public-evidence-index/v1');
let payload = '';
for (const [i, item] of index.parts.entries()) {
  assert(/^images-\d{2}\.json$/.test(item.file));
  const bytes = await readFile(path.join(here, item.file));
  assert.equal(bytes.length, item.bytes); assert.equal(hash(bytes), item.sha256);
  const part = JSON.parse(bytes); assert.equal(part.schema, 'zplay/evidence-chunk/v1'); assert.equal(part.part, i + 1);
  assert.equal(typeof part.data, 'string'); payload += part.data;
}
assert.equal(Buffer.byteLength(payload), index.payloadBytes); assert.equal(hash(payload), index.payloadSha256);
const bundle = JSON.parse(payload); assert.equal(bundle.schema, 'zplay/popx-public-evidence/v1');
assert.equal(bundle.count, index.count); assert.equal(bundle.media.length, index.count);
const verified = [], seen = new Set(); let total = 0;
for (const [i, item] of bundle.media.entries()) {
  assert(/^(reference-evidence|browser-evidence)\/(official-|first-|corrected-|mobile-)[a-zA-Z0-9_-]+\.jpg$/.test(item.path));
  assert(!seen.has(item.path)); seen.add(item.path);
  const bytes = Buffer.from(item.base64, 'base64');
  assert.equal(bytes.length, item.bytes); assert.equal(hash(bytes), item.sha256);
  assert.deepEqual({ path: item.path, bytes: item.bytes, sha256: item.sha256 }, index.media[i]);
  const target = path.resolve(root, item.path); assert(target.startsWith(root + path.sep));
  let missing = false;
  try { assert.deepEqual(await readFile(target), bytes, 'Existing evidence differs: ' + item.path); }
  catch (error) { if (error.code !== 'ENOENT') throw error; missing = true; }
  verified.push({ target, bytes, missing }); total += bytes.length;
}
assert.equal(total, index.totalBytes); assert.equal(total, bundle.totalBytes);
let restored = 0;
for (const item of verified) if (item.missing) {
  await mkdir(path.dirname(item.target), { recursive: true });
  await writeFile(item.target, item.bytes, { flag: 'wx' }); restored++;
}
console.log(JSON.stringify({ verified: verified.length, restored, bytes: total }));
