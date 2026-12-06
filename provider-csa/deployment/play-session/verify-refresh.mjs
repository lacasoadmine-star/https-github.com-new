import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { runInNewContext } from 'node:vm';
import { version } from './refresh.mjs';

const dir = resolve(process.argv[2]);
const moduleUrl = name => pathToFileURL(resolve(dir, name));
const { assets } = await import(moduleUrl('assets.mjs'));
const { playShell, playFailure } = await import(moduleUrl('play-shell.mjs'));
const worker = await readFile(moduleUrl('worker.mjs'), 'utf8');
const id = '01000000-0000-4000-8000-000000000001';
const path = '/games/csa_69877';
const origin = 'https://nextwin.superwinn.net';
const shell = playShell({ id, title: 'Multi Hot 10', url: 'https://eu-server.ssgportal.com/GameLauncher/Loader.aspx?Token=fixture' });
const html = await shell.text();
assert.match(html, /rel="preconnect" href="https:\/\/eu-server\.ssgportal\.com"/);
assert.match(html, /id="retry-play" type="button" hidden/);
assert.match(html, new RegExp('play-session\\.mjs\\?v=' + version));
assert.match(html, new RegExp('play-recover\\.mjs\\?v=' + version));
assert.doesNotMatch(shell.headers.get('link') || '', /Token/);
const expired = playFailure('PLAY_SESSION_EXPIRED', 410);
assert.equal(expired.status, 410);
assert.match(await expired.text(), /Game session expired[\s\S]*Reopen game/);
assert.match(worker, /if\(result\.status===410\)return playFailure\('PLAY_SESSION_EXPIRED',410\)/);
assert.match(assets['game.mjs'].body, /await beginPlay\(location\.pathname\)/);
assert.doesNotMatch(assets['game.mjs'].body, /fetch\('\/api\/csa\/launch'/);

const events = {}, calls = [], beacons = [], navigations = [];
const status = { hidden: true, textContent: 'Reconnecting to the game…' };
const retry = { hidden: true, addEventListener(name, fn) { events.retry = fn; } };
const frame = { inert: false };
const exit = { addEventListener(name, fn) { events.exit = fn; } };
let respond = () => Response.json({ active: true });
const browser = {
  AbortSignal, Blob,
  fetch: async (url, options) => { calls.push([url, JSON.parse(options.body)]); return respond(); },
  location: { origin, pathname: path, replace: value => navigations.push(value) },
  setInterval: fn => (events.tick = fn),
  clearInterval: () => {},
  document: {
    body: { dataset: { playId: id } },
    hidden: false,
    querySelector: () => frame,
    getElementById: name => ({ connection: status, 'retry-play': retry, exit })[name],
    addEventListener(name, fn) { events[name] = fn; },
  },
  window: { addEventListener(name, fn) { events[name] = fn; } },
  navigator: { sendBeacon: (_, body) => { beacons.push(body); return true; } },
  beginPlay: async target => { calls.push(['beginPlay', target]); },
};
runInNewContext(assets['play-session.mjs'].body, browser);
runInNewContext('{\n' + assets['play-recover.mjs'].body.replace(/^import [^\n]+\n/, '') + '\n}', browser);
await new Promise(resolve => setImmediate(resolve));
events.pagehide({ persisted: true });
events.pageshow({ persisted: true });
await new Promise(resolve => setImmediate(resolve));
assert.equal(calls.length, 2);
assert.deepEqual(beacons, []);

respond = () => new Response(null, { status: 503 });
await events.tick();
assert.equal(status.hidden, false);
assert.equal(retry.hidden, true);
assert.equal(frame.inert, false);
respond = () => Response.json({ active: true });
await events.tick();
assert.equal(status.hidden, true);

respond = () => Response.json({ error: 'PLAY_SESSION_EXPIRED' }, { status: 410 });
await events.tick();
assert.equal(frame.inert, true);
assert.equal(retry.hidden, false);
assert.match(status.textContent, /session expired/);
assert.deepEqual(navigations, []);
assert.deepEqual(beacons, []);
assert.ok(calls.every(([url]) => url === '/api/csa/play-session'));
await events.retry();
assert.deepEqual(calls.at(-1), ['beginPlay', path]);
console.log('PASS: provider preconnect, scoped Play intent, mobile history restore, transient errors and explicit expiry recovery.');
