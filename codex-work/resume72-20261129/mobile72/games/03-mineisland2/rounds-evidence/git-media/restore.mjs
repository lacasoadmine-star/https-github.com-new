#!/usr/bin/env node
/** Restore only the three frozen public Mine Island2 DEMO evidence JPEGs. */
import { readFile, lstat, mkdir, open } from 'node:fs/promises';
import { constants } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join, parse, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ARCHIVE = Object.freeze({
  path: 'mineisland2-six-round-images.json',
  bytes: 215765,
  sha256: 'df4ac044e840806039475024748ad2ae764fe787c9d3f37288266a6070085f47',
  expectedGitBlobSha1: 'ab8f231725e3892d2c8b52c17617081acb2cd12c'
});
const MEMBERS = Object.freeze([
  { path: 'final-native-state.jpg', bytes: 58575,
    sha256: '3c783f8ccf5f951f1432182986e2af6158986ed95a21f260601de0ff2f787e22' },
  { path: 'round-1-collect.jpg', bytes: 48081,
    sha256: '47573188809cdc82cbf075aaa0d4a254121b90560afdd134859df3e1c23f768c' },
  { path: 'round-1-play.jpg', bytes: 53777,
    sha256: '22f21dc853fd8e0dc6f8ec99e9f409f27c26268430ef04bbc24452d3c70742e7' }
]);
const FACTS = Object.freeze({
  acceptedRounds: 6, acceptedPlayActions: 6, acceptedJumpActions: 10,
  acceptedCollectActions: 3, nativeRejectedActions: 0, uncertainActions: 0,
  currency: 'DMO', initialBalanceCents: 2000000, stakeCents: 60,
  cashoutCreditCents: 45, finalBalanceCents: 1999985,
  allRoundsSettled: true, finalNativeLabel: 'PLAY', playerActions: 0,
  paidETBActions: 0, autoplayStarts: 0, portalBehaviorVerified: false,
  done: false, queueAdvanced: false,
  stopReason: 'Time budget reached before another round'
});
const SOURCE_PINS = Object.freeze({
  'summary.json': 'c0fda75e708358b9b692c47956d8fdfcd81aeabb877ac6812f875ee799832122',
  'round-actions.json': 'ff0748a35c9c4b3e95ff06ecda52b37d761a05d7c31d7cf4dadfd7a2915b9941',
  'evidence-index.json': '742229d4b1df41755045cae6fdb40a8cabda2062e6a60964c3addb58ba46e3d2'
});
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const gitBlobSha1 = bytes => createHash('sha1')
  .update(`blob ${bytes.length}\0`).update(bytes).digest('hex');
const insist = (condition, message) => { if (!condition) throw new Error(message); };

function verifyFields(actual, expected, label) {
  insist(actual && typeof actual === 'object', `${label} missing`);
  insist(Object.keys(actual).length === Object.keys(expected).length, `${label} field count mismatch`);
  for (const [key, value] of Object.entries(expected)) {
    insist(actual[key] === value, `${label}.${key} mismatch`);
  }
}

async function verifyArchive() {
  const index = JSON.parse(await readFile(join(HERE, 'index.json'), 'utf8'));
  insist(index.schema === 'zplay.mineisland2.rounds-images-index/v1', 'Index schema mismatch');
  verifyFields(index.archive, ARCHIVE, 'index.archive');
  verifyFields(index.facts, FACTS, 'index.facts');
  verifyFields(index.sourceEvidencePins, SOURCE_PINS, 'index.sourceEvidencePins');
  const bytes = await readFile(join(HERE, ARCHIVE.path));
  insist(bytes.length === ARCHIVE.bytes, 'Archive byte count mismatch');
  insist(sha256(bytes) === ARCHIVE.sha256, 'Archive SHA-256 mismatch');
  insist(gitBlobSha1(bytes) === ARCHIVE.expectedGitBlobSha1, 'Archive Git blob SHA-1 mismatch');
  const archive = JSON.parse(bytes.toString('utf8'));
  insist(archive.schema === 'zplay.mineisland2.rounds-images-json/v1', 'Archive schema mismatch');
  insist(archive.format === 'utf8-json-canonical-base64-members', 'Archive format mismatch');
  insist(archive.memberCount === 3 && archive.memberBytes === 160433, 'Archive member totals mismatch');
  verifyFields(archive.facts, FACTS, 'archive.facts');
  verifyFields(archive.sourceEvidencePins, SOURCE_PINS, 'archive.sourceEvidencePins');
  insist(FACTS.initialBalanceCents - FACTS.stakeCents + FACTS.cashoutCreditCents === FACTS.finalBalanceCents,
    'Frozen DMO reconciliation failed');
  insist(Array.isArray(archive.members) && archive.members.length === MEMBERS.length, 'Archive member list mismatch');
  insist(Array.isArray(index.members) && index.members.length === MEMBERS.length, 'Index member list mismatch');
  return MEMBERS.map((pin, i) => {
    const member = archive.members[i], indexed = index.members[i];
    for (const [key, value] of Object.entries(pin)) {
      insist(member[key] === value && indexed[key] === value, `Member ${i}.${key} mismatch`);
    }
    insist(member.mediaType === 'image/jpeg' && indexed.mediaType === 'image/jpeg', `Member ${i} type mismatch`);
    insist(typeof member.base64 === 'string', `Member ${i} base64 missing`);
    const decoded = Buffer.from(member.base64, 'base64');
    insist(decoded.toString('base64') === member.base64, `Member ${i} base64 is not canonical`);
    insist(decoded.length === pin.bytes && sha256(decoded) === pin.sha256, `Member ${i} decoded bytes mismatch`);
    return { ...pin, decoded };
  });
}

async function statIfPresent(path) {
  try { return await lstat(path); }
  catch (error) { if (error.code === 'ENOENT') return null; throw error; }
}

async function checkDirectoryPath(path) {
  const absolute = resolve(path), root = parse(absolute).root;
  let cursor = root;
  for (const part of relative(root, absolute).split(sep).filter(Boolean)) {
    cursor = join(cursor, part);
    const stat = await statIfPresent(cursor);
    if (!stat) continue;
    insist(!stat.isSymbolicLink(), `Refuse symlink directory: ${cursor}`);
    insist(stat.isDirectory(), `Output parent is not a directory: ${cursor}`);
  }
}

async function restore(members, output) {
  await checkDirectoryPath(output);
  const pending = [], unchanged = [];
  // Every existing destination is checked before creating any directory/file.
  for (const member of members) {
    const target = join(output, member.path), stat = await statIfPresent(target);
    if (!stat) { pending.push({ ...member, target }); continue; }
    insist(stat.isFile() && !stat.isSymbolicLink(), `Refuse nonregular output: ${target}`);
    const existing = await readFile(target);
    insist(existing.length === member.bytes && sha256(existing) === member.sha256,
      `Refuse to overwrite mismatched file: ${target}`);
    unchanged.push(member.path);
  }
  if (pending.length) {
    await mkdir(output, { recursive: true });
    await checkDirectoryPath(output);
  }
  const written = [];
  for (const member of pending) {
    const flags = constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | (constants.O_NOFOLLOW || 0);
    const file = await open(member.target, flags, 0o644);
    try { await file.writeFile(member.decoded); }
    finally { await file.close(); }
    const restored = await readFile(member.target);
    insist(restored.length === member.bytes && sha256(restored) === member.sha256,
      `Restored byte verification failed: ${member.path}`);
    written.push(member.path);
  }
  return { output, written, unchanged };
}

async function main() {
  const args = process.argv.slice(2);
  let verifyOnly = false, output = resolve(HERE, '..');
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--verify-only') verifyOnly = true;
    else if (args[i] === '--output' && args[i + 1]) output = resolve(args[++i]);
    else if (args[i] === '--help') {
      process.stdout.write('node restore.mjs [--verify-only] [--output DIRECTORY]\n');
      return;
    } else throw new Error(`Unknown or incomplete option: ${args[i]}`);
  }
  const members = await verifyArchive();
  const result = {
    status: verifyOnly ? 'VERIFIED_ONLY' : 'RESTORED_OR_ALREADY_IDENTICAL',
    archive: ARCHIVE, memberCount: members.length,
    memberBytes: members.reduce((sum, member) => sum + member.bytes, 0),
    facts: FACTS,
    ...(verifyOnly ? {} : await restore(members, output))
  };
  process.stdout.write(JSON.stringify(result, null, 2) + '\n');
}

try { await main(); }
catch (error) {
  process.stderr.write(`Restore refused: ${error.message}\n`);
  process.exitCode = 1;
}
