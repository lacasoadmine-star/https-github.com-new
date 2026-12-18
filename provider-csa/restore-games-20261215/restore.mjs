// Build an isolated Games change from the two version-specific Worker exports.
// Both inputs are maps of module name to decoded UTF-8 source. No deployment or
// binding values are required here. Abort on an unexpected mixed module.
import {createHash} from 'node:crypto';

export const revision = 'games-dec15-20261218-r1';
const sourceFiles = [
  'worker.mjs', 'dashboard-patch.mjs', 'api.mjs', 'provider-launch-check.mjs',
  'directory.mjs', 'play-shell.mjs', 'assets.mjs', 'catalogue.mjs',
  'guest-play-entry-20261212/wrapper.mjs',
];
const fingerprint = modules => createHash('sha256')
  .update(JSON.stringify(sourceFiles.map(k => [k, modules[k]]))).digest('hex');
const december15 = '6ad85f179d99327dcab7b7f021ee1d1e4e495dd306b181b0e23330856dc919e6';
const current = 'ef0d743832ef3409494a92471fd9b6cf18ccc1f3d38833db6577494b416b7af6';

function block(source, from, to) {
  const i = source.indexOf(from), j = source.indexOf(to, i + from.length);
  if (i < 0 || j < 0 || i !== source.lastIndexOf(from) || j !== source.lastIndexOf(to))
    throw Error('Unexpected source boundary ' + from);
  return source.slice(i, j);
}

const gameAssets = [
  'preferences.mjs', 'catalogue-directory.mjs', 'catalogue-first-page.mjs',
  'catalogue-controls.mjs', 'catalogue-play.mjs', 'dashboard-catalogue.mjs',
  'play-resume.mjs', 'play-recover.mjs', 'game.mjs', 'dashboard-r3.mjs',
];
function fresh(text) {
  return text.replace(/(\/([\w-]+\.mjs)\?v=)[\w-]+/g, (all, prefix, name) =>
    gameAssets.includes(name) && name !== 'catalogue-directory.mjs' ? prefix + revision : all);
}
const prefix = 'export const assets=';
function assets(modules) {
  const src = modules['assets.mjs'];
  if (!src.startsWith(prefix) || !src.endsWith(';\n')) throw Error('Unexpected asset index');
  return JSON.parse(src.slice(prefix.length, -2));
}

export function restoreGames(live, historical) {
  if (fingerprint(historical) !== december15 || fingerprint(live) !== current)
    throw Error('Recheck the two deployed sources before building Games');
  const result = {...live};
  // The current lazy index returns the same pages while avoiding a full sort
  // and eager DTO construction on the first visit to each isolate.
  for (const path of ['api.mjs','provider-launch-check.mjs',
                      'dashboard-patch.mjs','directory.mjs','play-shell.mjs'])
    result[path] = fresh(historical[path]);

  const active = assets(live), original = assets(historical);
  for (const name of gameAssets) {
    if (active[name].type !== original[name].type) throw Error('Changed MIME type ' + name);
    active[name].body = fresh(original[name].body);
  }
  result['assets.mjs'] = prefix + JSON.stringify(active) + ';\n';
  // Keep the original directory marker for the guest login continuation.
  const wrapper = 'guest-play-entry-20261212/wrapper.mjs';
  result[wrapper] = live[wrapper].replace('guest-login-20261212-r1', revision);

  let worker = live['worker.mjs'];
  const old = historical['worker.mjs'];
  function restoreBlock(start, end, oldStart = start) {
    const before = block(worker, start, end);
    const after = block(old, oldStart, end);
    worker = worker.replace(before, () => after);
  }
  restoreBlock(' async function readIdentity(', ' return {...retained,async fetch(', ' async function realSession(');
  restoreBlock('  const warmCatalogue=', "  if(path==='/api/csa/activity')", "  if(env.SECURITY_ENFORCE==='true'&&(path.startsWith(");
  restoreBlock('    return new HTMLRewriter()', "   }catch{return json({error:'PRESENTATION_SOURCE_CHANGED'}");
  restoreBlock('  const gamePage=', '  const supportLogoName=');
  // Keep the active signed wallet, private receipts, ranking feeds, login-bound
  // legacy JSON response, account routes and every other module unchanged.
  result['worker.mjs'] = fresh(worker);
  return result;
}
