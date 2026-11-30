// Losslessly preserve only this game's public-demo and isolated-fixture images.
import { readFile, readdir, mkdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const here = path.dirname(fileURLToPath(import.meta.url));
const output = path.join(here, 'evidence-media');
const media = [];
for (const folder of ['reference-evidence', 'browser-evidence']) {
  for (const name of (await readdir(path.join(here, folder))).sort()) {
    if (!/^(official-|first-|corrected-|mobile-)[a-zA-Z0-9_-]+\.jpg$/.test(name)) continue;
    const bytes = await readFile(path.join(here, folder, name));
    media.push({ path: `${folder}/${name}`, bytes: bytes.length,
      sha256: createHash('sha256').update(bytes).digest('hex'), base64: bytes.toString('base64') });
  }
}
const payload = JSON.stringify({ schema: 'zplay/popx-public-evidence/v1',
  scope: 'Current public official free-DEMO or synthetic .invalid QA; no Player account screenshots.',
  count: media.length, totalBytes: media.reduce((n, entry) => n + entry.bytes, 0), media });
await mkdir(output, { recursive: true });
// Keep individual Git tree entries below the already verified connector bound.
const pieces = [];
for (let offset = 0; offset < payload.length; offset += 1800000) {
  const name = `images-${String(pieces.length + 1).padStart(2, '0')}.json`;
  const body = JSON.stringify({ schema: 'zplay/evidence-chunk/v1', part: pieces.length + 1, data: payload.slice(offset, offset + 1800000) });
  await writeFile(path.join(output, name), body);
  pieces.push({ file: name, bytes: Buffer.byteLength(body), sha256: createHash('sha256').update(body).digest('hex') });
}
const index = { schema: 'zplay/popx-public-evidence-index/v1', count: media.length,
  totalBytes: media.reduce((n, entry) => n + entry.bytes, 0), payloadBytes: Buffer.byteLength(payload),
  payloadSha256: createHash('sha256').update(payload).digest('hex'), parts: pieces,
  media: media.map(({ base64, ...entry }) => entry) };
await writeFile(path.join(output, 'index.json'), JSON.stringify(index, null, 2) + '\n');
console.log(JSON.stringify({ images: index.count, imageBytes: index.totalBytes, parts: pieces.length, payloadSha256: index.payloadSha256 }));
