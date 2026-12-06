// Apply the Play-only delta to the exact deployed provider modules.
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

export const version = 'play-spin-20261206-r4';
const base = 'play-session-20261206-r3';
const prefix = 'export const assets=';
const assetPath = '/csa-assets-r3/';

function replaceOnce(source, from, to) {
  const parts = source.split(from);
  if (parts.length !== 2) throw Error('Unexpected active Play source: ' + from.slice(0, 80));
  return parts.join(to);
}

export function updateModules(modules, recovery, heartbeat) {
  const edits = {};
  let worker = modules['worker.mjs'];
  worker = replaceOnce(worker, '    if(result.status===410)return Response.redirect(url.origin+\'/?view=games\',303);',
    "    if(result.status===410)return playFailure('PLAY_SESSION_EXPIRED',410);");
  edits['worker.mjs'] = worker;

  let shell = modules['play-shell.mjs'];
  shell = replaceOnce(shell, "throw Error('INVALID_PLAY_ID');",
    "throw Error('INVALID_PLAY_ID');\n const studioOrigin = new URL(url).origin;");
  shell = replaceOnce(shell, "<title>'+escape(title)+'",
    '<link rel="preconnect" href="\' + escape(studioOrigin) + \'"><title>\' + escape(title) + \'');
  shell = replaceOnce(shell, 'play-session.css?v=20261206-r2', 'play-session.css?v=' + version);
  shell = replaceOnce(shell, 'play-session.mjs?v=' + base, 'play-session.mjs?v=' + version);
  shell = replaceOnce(shell, '</script></head><body data-play-id',
    '</script><script type="module" src="' + assetPath + 'play-recover.mjs?v=' + version + '"></script></head><body data-play-id');
  shell = replaceOnce(shell, 'Reconnecting to the game…</p>', 'Reconnecting to the game…</p><button id="retry-play" type="button" hidden>Reopen game</button>');
  shell = replaceOnce(shell, "export function playFailure(code,status=503){", `export function playFailure(code,status=503){
 if(code==='PLAY_SESSION_EXPIRED'){
  return new Response('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Game session expired</title><script type="module" src="${assetPath}play-recover.mjs?v=${version}"></script></head><body><h1>Game session expired</h1><p id="connection" role="status">Reopen the game to continue.</p><button id="retry-play" type="button">Reopen game</button> <a href="/?view=games">Return to Games</a></body></html>',{status,headers:{'content-type':'text/html; charset=utf-8','cache-control':'no-store','referrer-policy':'no-referrer','content-security-policy':"default-src 'none'; script-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'self'"}});
 }`);
  edits['play-shell.mjs'] = shell;

  const raw = modules['assets.mjs'];
  if (!raw.startsWith(prefix)) throw Error('Unexpected provider assets');
  const assets = JSON.parse(raw.slice(prefix.length).trim().replace(/;$/, ''));
  const game = assets['game.mjs'].body;
  const start = game.indexOf('  // Launch already authenticates');
  const end = game.indexOf('\n }catch(error)', start);
  if (start < 0 || end < 0 || !game.slice(start, end).includes("fetch('/api/csa/launch'")) throw Error('Unexpected fallback Play source');
  const gameSource = "import { beginPlay } from '" + assetPath + "preferences.mjs?v=" + base + "';\n" +
    game.slice(0, start) + '  await beginPlay(location.pathname);\n  active=true;' + game.slice(end);
  let body = replaceOnce(raw, JSON.stringify(game), JSON.stringify(gameSource));
  body = replaceOnce(body, JSON.stringify(assets['game.html'].body),
    JSON.stringify(replaceOnce(assets['game.html'].body, 'game.mjs?v=superwin-text-20261206-r1', 'game.mjs?v=' + version)));
  body = replaceOnce(body, JSON.stringify(assets['play-session.mjs'].body), JSON.stringify(heartbeat));
  const css = assets['play-session.css'].body;
  body = replaceOnce(body, JSON.stringify(css), JSON.stringify(css +
    '#retry-play:not([hidden]){position:fixed;inset:auto 12px max(12px,env(safe-area-inset-bottom)) auto;min-height:44px;padding:0 12px;z-index:1}#connection:has(+ #retry-play:not([hidden])){margin-bottom:56px}'));
  const recoveryEntry = JSON.stringify({type: 'application/javascript; charset=utf-8', body: recovery});
  edits['assets.mjs'] = replaceOnce(body, prefix + '{', prefix + '{"play-recover.mjs":' + recoveryEntry + ',');
  return edits;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [, , input, output] = process.argv;
  const names = ['worker.mjs', 'play-shell.mjs', 'assets.mjs'];
  const modules = Object.fromEntries(await Promise.all(names.map(async name => [name, await readFile(join(input, name), 'utf8')])));
  const [recovery, heartbeat] = await Promise.all(['recover.mjs', 'heartbeat-r4.mjs'].map(name => readFile(new URL(name, import.meta.url), 'utf8')));
  for (const [name, source] of Object.entries(updateModules(modules, recovery, heartbeat))) await writeFile(join(output, name), source);
}
