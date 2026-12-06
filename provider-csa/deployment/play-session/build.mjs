// The deployed provider bundle has newer modules than the original repository snapshot.
// Apply only these edits to an exported active version. Fail on an unexpected source.
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

export const version = 'play-session-20261206-r3';

function change(source, old, replacement, count = 1) {
  const parts = source.split(old);
  if (parts.length !== count + 1) throw Error('Unexpected Play module revision: ' + old.slice(0, 70));
  return parts.join(replacement);
}

function versionAsset(source, name, current, count = 1) {
  return change(source, name + '?v=' + current, name + '?v=' + version, count);
}

export async function repair(directory, destination) {
  const load = name => readFile(join(directory, name), 'utf8');
  const [raw, lobby, worker, shell, heartbeat] = await Promise.all([
    load('assets.mjs'), load('dashboard-patch.mjs'), load('worker.mjs'), load('play-shell.mjs'),
    readFile(new URL('./heartbeat.mjs', import.meta.url), 'utf8'),
  ]);
  const prefix = 'export const assets=';
  if (!raw.startsWith(prefix)) throw Error('Unexpected asset format');
  const assets = JSON.parse(raw.slice(prefix.length).trim().replace(/;$/, ''));
  const preferences = assets['preferences.mjs'].body;
  const start = preferences.indexOf('async function releasePrevious()');
  const end = preferences.indexOf('export function pendingPlay', start);
  if (start < 0 || end < start || !preferences.slice(start, end).includes("action:'end-current'")) {
    throw Error('Unexpected lobby cleanup implementation');
  }
  const launch = change(preferences.slice(0, start) + preferences.slice(end), ' await release;\n', '');
  // Replace just the serialized bodies to preserve every unrelated asset byte.
  let bundle = change(raw, JSON.stringify(preferences), JSON.stringify(launch));
  for (const name of ['dashboard-r3.mjs', 'play-resume.mjs']) {
    const original = assets[name].body;
    bundle = change(bundle, JSON.stringify(original), JSON.stringify(versionAsset(original, 'preferences.mjs', 'support-flow-20261206-r2')));
  }
  bundle = change(bundle, JSON.stringify(assets['play-session.mjs'].body), JSON.stringify(heartbeat));

  let entry = versionAsset(worker, 'dashboard-r3.mjs', 'support-flow-20261206-r2', 2);
  entry = versionAsset(entry, 'play-resume.mjs', 'support-flow-20261206-r2');
  entry = change(entry, "if(p===lobby)e.setAttribute('src',p+'?csa=support-flow-20261206-r2')", "if(p===lobby)e.setAttribute('src',p+'?csa=" + version + "')");
  // Old cached lobby modules send end-current without any game ID, including from
  // other tabs. Never forward that operation to the account-wide wallet session.
  entry = change(entry, "['heartbeat','end','end-current'].includes(body.action)", "['heartbeat','end'].includes(body.action)||typeof body.id!=='string'||!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(body.id)");
  const imports = versionAsset(versionAsset(lobby, 'dashboard-r3.mjs', 'support-flow-20261206-r1'), 'preferences.mjs', 'support-flow-20261206-r1');
  const game = change(versionAsset(shell, 'play-session.mjs', '20261206-r2'), 'Game connection paused. Return to Games and select Play Now.', 'Reconnecting to the game…');
  for (const [name, source] of Object.entries({
    'assets.mjs': bundle, 'dashboard-patch.mjs': imports, 'worker.mjs': entry, 'play-shell.mjs': game,
  })) await writeFile(join(destination, name), source);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await repair(process.argv[2], process.argv[3]);
}
