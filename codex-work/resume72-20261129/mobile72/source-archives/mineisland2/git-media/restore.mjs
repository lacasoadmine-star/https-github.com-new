#!/usr/bin/env node
/** Restore the exact frozen Mine Island2 archive using Node built-ins only. */
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {inflateRawSync} from 'node:zlib';
import {TextDecoder} from 'node:util';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ARCHIVE_BYTES = 8_170_127;
const ARCHIVE_SHA256 = 'f74bdbf4cfb72c8a712707c09478bc74442b7ce3276457837f90c27c684c2c05';
const MEMBER_COUNT = 109;
const MAX_CHARS = 1_800_000;
const utf8 = new TextDecoder('utf-8', {fatal: true});
const hash = b => createHash('sha256').update(b).digest('hex');
const assert = (ok, why) => { if (!ok) throw new Error(why); };

function lstatOptional(file) {
  try { return fs.lstatSync(file); }
  catch (error) { if (error.code === 'ENOENT') return null; throw error; }
}

function regularFile(file) {
  const st = fs.lstatSync(file);
  assert(st.isFile() && !st.isSymbolicLink(), `Expected regular file: ${file}`);
  return fs.readFileSync(file);
}

function loadPinned(file, expected) {
  const raw = regularFile(file);
  assert(raw.length === expected.bytes && hash(raw) === expected.sha256,
    `Byte/hash mismatch: ${path.basename(file)}`);
  return raw;
}

function safeMember(name) {
  assert(typeof name === 'string' && name.length > 0 && !name.includes('\0') &&
    !name.includes('\\') && !name.includes(':') && !path.posix.isAbsolute(name) &&
    name.split('/').every(s => s && s !== '.' && s !== '..'), 'Unsafe archive member path');
  return name;
}

const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = (c & 1) ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  crcTable[n] = c >>> 0;
}
function crc32(bytes) {
  let c = 0xffffffff;
  for (const byte of bytes) c = crcTable[(c ^ byte) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function unpackPinnedZip(zip) {
  // This is the exact deterministic, single-disk, non-ZIP64 archive we created.
  const end = zip.length - 22;
  assert(end >= 0 && zip.readUInt32LE(end) === 0x06054b50, 'Invalid ZIP end record');
  assert(zip.readUInt16LE(end + 4) === 0 && zip.readUInt16LE(end + 6) === 0 &&
    zip.readUInt16LE(end + 20) === 0, 'Multi-disk/commented archives are unsupported');
  const count = zip.readUInt16LE(end + 10);
  assert(count === MEMBER_COUNT + 1 && zip.readUInt16LE(end + 8) === count,
    'Unexpected ZIP entry count');
  const directorySize = zip.readUInt32LE(end + 12);
  const directoryOffset = zip.readUInt32LE(end + 16);
  assert(directoryOffset + directorySize === end, 'Invalid ZIP central directory');
  const files = new Map();
  const spans = [];
  let at = directoryOffset;
  for (let i = 0; i < count; i++) {
    assert(at + 46 <= end && zip.readUInt32LE(at) === 0x02014b50, 'Invalid ZIP entry');
    const flags = zip.readUInt16LE(at + 8), method = zip.readUInt16LE(at + 10);
    const crc = zip.readUInt32LE(at + 16), packed = zip.readUInt32LE(at + 20);
    const size = zip.readUInt32LE(at + 24), nameSize = zip.readUInt16LE(at + 28);
    const extraSize = zip.readUInt16LE(at + 30), commentSize = zip.readUInt16LE(at + 32);
    const disk = zip.readUInt16LE(at + 34), mode = zip.readUInt32LE(at + 38) >>> 16;
    const local = zip.readUInt32LE(at + 42);
    assert((flags & ~0x0800) === 0 && (method === 0 || method === 8) && disk === 0,
      'Encrypted/described/unsupported ZIP entry');
    assert((mode & 0o170000) === 0o100000 && extraSize === 0 && commentSize === 0,
      'Expected ordinary files without extended ZIP fields');
    assert(at + 46 + nameSize <= end, 'Truncated ZIP filename');
    const name = safeMember(utf8.decode(zip.subarray(at + 46, at + 46 + nameSize)));
    assert(!files.has(name), 'Duplicate ZIP member');
    assert(local + 30 <= directoryOffset && zip.readUInt32LE(local) === 0x04034b50,
      'Invalid local ZIP header');
    const localName = zip.readUInt16LE(local + 26), localExtra = zip.readUInt16LE(local + 28);
    assert(zip.readUInt16LE(local + 6) === flags && zip.readUInt16LE(local + 8) === method &&
      zip.readUInt32LE(local + 14) === crc && zip.readUInt32LE(local + 18) === packed &&
      zip.readUInt32LE(local + 22) === size && localName === nameSize && localExtra === 0,
      'ZIP local/central header disagreement');
    const dataAt = local + 30 + localName + localExtra;
    assert(dataAt + packed <= directoryOffset &&
      utf8.decode(zip.subarray(local + 30, local + 30 + localName)) === name,
      'ZIP member bounds/name mismatch');
    const compressed = zip.subarray(dataAt, dataAt + packed);
    const data = method === 8 ? inflateRawSync(compressed, {maxOutputLength: Math.max(1, size)}) : Buffer.from(compressed);
    assert(data.length === size && crc32(data) === crc, `ZIP length/CRC mismatch: ${name}`);
    files.set(name, data);
    spans.push([local, dataAt + packed]);
    at += 46 + nameSize + extraSize + commentSize;
  }
  assert(at === end, 'Unexpected ZIP directory bytes');
  spans.sort((a, b) => a[0] - b[0]);
  assert(spans.every((span, i) => i === 0 || spans[i - 1][1] <= span[0]), 'Overlapping ZIP entries');
  return files;
}

function validate() {
  const index = JSON.parse(utf8.decode(regularFile(path.join(HERE, 'index.json'))));
  assert(index.schema === 'zplay.mobile72.git-media/v1' && index.sourceKey === 'mineisland2',
    'Wrong transport index');
  assert(index.archive.bytes === ARCHIVE_BYTES && index.archive.sha256 === ARCHIVE_SHA256 &&
    index.archive.name === 'mineisland2-public-media.zip' && index.members.count === MEMBER_COUNT,
    'The index does not identify the accepted frozen archive');
  assert(index.chunks.length === 7, 'Expected seven text chunks');
  let offset = 0;
  const buffers = [];
  for (let i = 0; i < index.chunks.length; i++) {
    const pin = index.chunks[i];
    const filename = `chunk-${String(i + 1).padStart(2, '0')}.json`;
    assert(pin.file === filename && pin.ordinal === i + 1 && pin.offsetBytes === offset,
      'Chunk order/offset mismatch');
    const raw = loadPinned(path.join(HERE, filename), {bytes: pin.utf8Bytes, sha256: pin.utf8Sha256});
    const text = utf8.decode(raw);
    assert(raw.length <= MAX_CHARS && text.length <= MAX_CHARS, 'Text chunk exceeds transport limit');
    const chunk = JSON.parse(text);
    assert(chunk.schema === 'zplay.mobile72.git-media-chunk/v1' && chunk.ordinal === i + 1 &&
      chunk.chunks === 7 && chunk.archiveSha256 === ARCHIVE_SHA256 && chunk.offsetBytes === offset &&
      chunk.decodedBytes === pin.decodedBytes && chunk.decodedSha256 === pin.decodedSha256,
      'Chunk metadata mismatch');
    assert(typeof chunk.base64 === 'string' && chunk.base64.length === pin.base64Chars &&
      chunk.base64.length % 4 === 0 && !/[^A-Za-z0-9+/=]/.test(chunk.base64),
      'Invalid base64 payload');
    const decoded = Buffer.from(chunk.base64, 'base64');
    assert(decoded.toString('base64') === chunk.base64 && decoded.length === pin.decodedBytes &&
      hash(decoded) === pin.decodedSha256, 'Decoded chunk hash/length mismatch');
    buffers.push(decoded);
    offset += decoded.length;
  }
  const zip = Buffer.concat(buffers);
  assert(zip.length === ARCHIVE_BYTES && hash(zip) === ARCHIVE_SHA256, 'Whole archive hash/length mismatch');
  assert(index.members.file === 'members.sha256.json', 'Unexpected member manifest path');
  const memberBytes = loadPinned(path.join(HERE, index.members.file), index.members);
  const manifest = JSON.parse(utf8.decode(memberBytes));
  assert(manifest.schema === 'zplay.mobile72.archive-members/v1' && manifest.sourceKey === 'mineisland2' &&
    manifest.members.length === MEMBER_COUNT, 'Wrong source member manifest');
  const files = unpackPinnedZip(zip);
  assert(files.get('MEMBERS.sha256.json')?.equals(memberBytes), 'ZIP/external member manifest mismatch');
  const names = new Set();
  for (const entry of manifest.members) {
    const name = safeMember(entry.member);
    assert(!names.has(name) && name !== 'MEMBERS.sha256.json', 'Duplicate/reserved member manifest name');
    names.add(name);
    const data = files.get(name);
    assert(data && data.length === entry.bytes && hash(data) === entry.sha256,
      `Source member SHA256 mismatch: ${name}`);
  }
  assert(files.size === names.size + 1, 'Unlisted ZIP members');
  return {zip, files};
}

function assertDirectoryAncestors(target) {
  let p = path.dirname(target);
  while (true) {
    const st = lstatOptional(p);
    if (st) {
      assert(st.isDirectory() && !st.isSymbolicLink(), `Unsafe output ancestor: ${p}`);
    }
    const parent = path.dirname(p);
    if (parent === p) break;
    p = parent;
  }
}

function restore(output, zip, files, archiveOnly) {
  const root = path.resolve(output);
  const items = [['mineisland2-public-media.zip', zip], ...(!archiveOnly ? files : [])];
  const plan = [];
  // Preflight every output before creating even the output directory.
  for (const [name, data] of items) {
    const target = path.join(root, safeMember(name));
    assertDirectoryAncestors(target);
    const exists = Boolean(lstatOptional(target));
    if (exists) {
      const actual = regularFile(target);
      assert(actual.length === data.length && hash(actual) === hash(data),
        `Refusing to overwrite mismatched existing file: ${target}`);
    }
    plan.push({target, data, exists});
  }
  let created = 0;
  for (const item of plan) {
    if (item.exists) continue;
    fs.mkdirSync(path.dirname(item.target), {recursive: true});
    // Exclusive creation also prevents an intervening file from being overwritten.
    const fd = fs.openSync(item.target, 'wx', 0o644);
    try { fs.writeFileSync(fd, item.data); } finally { fs.closeSync(fd); }
    created++;
  }
  return {output: root, createdFiles: created, unchangedExistingFiles: plan.length - created};
}

try {
  let output = null, archiveOnly = false, verifyOnly = false;
  for (let i = 2; i < process.argv.length; i++) {
    const arg = process.argv[i];
    if (arg === '--verify-only') { verifyOnly = true; continue; }
    if (arg === '--archive-only') { archiveOnly = true; continue; }
    if (arg === '--output') {
      output = process.argv[++i];
      assert(output && !output.startsWith('--'), '--output requires a directory');
      continue;
    }
    throw new Error(`Unknown option: ${arg}`);
  }
  assert(!(verifyOnly && output), '--verify-only cannot be combined with --output');
  const {zip, files} = validate();
  const written = output ? restore(output, zip, files, archiveOnly) : {};
  console.log(JSON.stringify({verified: true, chunks: 7, archiveBytes: ARCHIVE_BYTES,
    archiveSha256: ARCHIVE_SHA256, verifiedSourceMembers: MEMBER_COUNT,
    verifiedZipEntries: files.size, mode: output ? (archiveOnly ? 'restore-archive' : 'restore-and-extract') : 'verify-only', ...written}));
} catch (error) {
  console.error(String(error.message || error));
  process.exitCode = 1;
}
