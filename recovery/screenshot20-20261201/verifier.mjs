import { createHash } from 'node:crypto';
import { lstat, readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const defaultRoot = path.resolve(here, '../..');
const defaultManifest = path.join(here, 'baseline-manifest.json');

function safeRelative(value) {
  return typeof value === 'string' && value.length > 0 &&
    !path.posix.isAbsolute(value) && !value.includes('\\') &&
    value.split('/').every(part => part !== '' && part !== '.' && part !== '..');
}

function ignoredLocal(name) {
  return name === '.env' || name.startsWith('.env.') ||
    /\.(?:pyc|pyo|db|db-wal|db-shm)$/.test(name);
}

/** Check a checkout without modifying it or following symbolic links. */
export async function verifyBaseline({ root = defaultRoot, manifest } = {}) {
  manifest ??= JSON.parse(await readFile(defaultManifest, 'utf8'));
  const files = manifest.files;
  if (!Array.isArray(files) || files.length !== manifest.fileCount ||
      !Array.isArray(manifest.protectedRoots) ||
      !Array.isArray(manifest.ignoredGeneratedDirectories)) {
    throw new Error('Invalid baseline manifest');
  }
  const expected = new Set();
  for (const file of files) {
    if (!safeRelative(file.path) || expected.has(file.path) ||
        !Number.isSafeInteger(file.bytes) || file.bytes < 0 ||
        !/^[a-f0-9]{64}$/.test(file.sha256)) {
      throw new Error('Invalid baseline file entry');
    }
    expected.add(file.path);
  }
  if (files.reduce((sum, file) => sum + file.bytes, 0) !== manifest.totalBytes ||
      !manifest.protectedRoots.every(safeRelative)) {
    throw new Error('Invalid baseline totals or protected roots');
  }
  root = path.resolve(root);
  const result = {
    schema: 'superwin/source-integrity-result/v1',
    baselineCommit: manifest.baselineCommit,
    passed: false,
    expectedFiles: files.length,
    verifiedFiles: 0,
    expectedBytes: manifest.totalBytes,
    verifiedBytes: 0,
    changed: [],
    missing: [],
    extra: [],
    unexpectedTypes: [],
    unreadable: [],
  };
  const unexpectedTypes = new Set();
  // Check parent directories too: a symlinked directory must not escape root.
  const checkedDirectories = new Map();
  async function parentIsDirectory(relative) {
    const components = relative.split('/').slice(0, -1);
    let current = '';
    for (const component of components) {
      current = current ? `${current}/${component}` : component;
      if (!checkedDirectories.has(current)) {
        try {
          const stat = await lstat(path.join(root, current));
          checkedDirectories.set(current, stat.isDirectory() && !stat.isSymbolicLink());
          if (!checkedDirectories.get(current)) unexpectedTypes.add(current);
        } catch (error) {
          if (error.code !== 'ENOENT') result.unreadable.push(current);
          checkedDirectories.set(current, false);
        }
      }
      if (!checkedDirectories.get(current)) return false;
    }
    return true;
  }
  for (const file of files) {
    if (!await parentIsDirectory(file.path)) {
      result.missing.push(file.path);
      continue;
    }
    try {
      const location = path.join(root, file.path);
      const stat = await lstat(location);
      if (!stat.isFile() || stat.isSymbolicLink()) {
        unexpectedTypes.add(file.path);
        continue;
      }
      const data = await readFile(location);
      const digest = createHash('sha256').update(data).digest('hex');
      if (data.length !== file.bytes || digest !== file.sha256) {
        result.changed.push(file.path);
      } else {
        result.verifiedFiles++;
        result.verifiedBytes += data.length;
      }
    } catch (error) {
      (error.code === 'ENOENT' ? result.missing : result.unreadable).push(file.path);
    }
  }
  const ignoredDirectories = new Set(manifest.ignoredGeneratedDirectories);
  async function walk(relative) {
    if (!await parentIsDirectory(`${relative}/__integrity_scan__`)) return;
    try {
      const stat = await lstat(path.join(root, relative));
      if (!stat.isDirectory() || stat.isSymbolicLink()) {
        unexpectedTypes.add(relative);
        return;
      }
      for (const entry of await readdir(path.join(root, relative), { withFileTypes: true })) {
        const name = `${relative}/${entry.name}`;
        if (entry.isDirectory() && ignoredDirectories.has(entry.name)) continue;
        if (!entry.isDirectory() && ignoredLocal(entry.name) && !expected.has(name)) continue;
        if (entry.isSymbolicLink()) unexpectedTypes.add(name);
        else if (entry.isDirectory()) await walk(name);
        else if (!expected.has(name)) result.extra.push(name);
      }
    } catch (error) {
      if (error.code !== 'ENOENT') result.unreadable.push(relative);
    }
  }
  for (const relative of manifest.protectedRoots) await walk(relative);
  result.unexpectedTypes = [...unexpectedTypes].sort();
  for (const field of ['changed', 'missing', 'extra', 'unreadable']) {
    result[field] = [...new Set(result[field])].sort();
  }
  result.passed = result.verifiedFiles === result.expectedFiles &&
    ['changed', 'missing', 'extra', 'unexpectedTypes', 'unreadable']
      .every(field => result[field].length === 0);
  return result;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const args = process.argv.slice(2);
    if (args.length && (args.length !== 2 || args[0] !== '--root')) {
      throw new Error('Usage: node verifier.mjs [--root CHECKOUT]');
    }
    const result = await verifyBaseline(args.length ? { root: args[1] } : {});
    process.stdout.write(`${JSON.stringify(result)}\n`);
    process.exitCode = result.passed ? 0 : 1;
  } catch (error) {
    process.stdout.write(`${JSON.stringify({ passed: false, error: error.message })}\n`);
    process.exitCode = 1;
  }
}
