// Run against the built provider module directory. No live accounts or funds.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { runInNewContext } from 'node:vm';
import { version } from './build.mjs';

const dir = resolve(process.argv[2]);
const moduleUrl = name => pathToFileURL(resolve(dir, name));
const { installCsa } = await import(moduleUrl('worker.mjs'));
const { assets } = await import(moduleUrl('assets.mjs'));
const { playShell } = await import(moduleUrl('play-shell.mjs'));
const origin = 'https://nextwin.superwinn.net';
const id = '01000000-0000-4000-8000-000000000001';
const requests = [];
const env = {
  PORTAL: 'player',
  CSA_WALLET: { async handle(r) {
    requests.push(await r.json());
    return Response.json({ active: requests.at(-1).action === 'heartbeat' });
  } },
};
const app = installCsa({ fetch: () => { throw Error('unexpected fallback'); } });
const call = body => app.fetch(new Request(origin + '/api/csa/play-session', {
  method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: JSON.stringify(body),
}), env, {});
assert.equal((await call({ action: 'end-current' })).status, 400);
assert.equal((await call({ action: 'end' })).status, 400);
assert.equal(requests.length, 0);
for (const action of ['heartbeat','end']) assert.equal((await call({ action, id })).status, 200);
assert.deepEqual(requests, [{ action: 'heartbeat', id }, { action: 'end', id }]);

const pref = assets['preferences.mjs'].body;
assert.doesNotMatch(pref, /end-current|releasePrevious|await release/);
for (const name of ['play-resume.mjs','dashboard-r3.mjs']) {
  assert.ok(assets[name].body.includes('preferences.mjs?v=' + version));
}
const lobby = await readFile(moduleUrl('dashboard-patch.mjs'), 'utf8');
for (const name of ['preferences.mjs','dashboard-r3.mjs']) assert.ok(lobby.includes(name + '?v=' + version));
const shell = await playShell({ id, title:'Multi Hot 5 Burn Wilds', url:'https://example.test/' }).text();
assert.ok(shell.includes('play-session.mjs?v=' + version));

function harness() {
  const actions = [], closes = [], navigation = [], events = {};
  const status = { hidden: true };
  let response = () => Response.json({ active:true }), timer = null;
  const context = {
    fetch: async (_,opts) => { actions.push(JSON.parse(opts.body)); return response(); },
    AbortSignal, Blob, setInterval: fn => (timer = fn), clearInterval: () => { timer = null; },
    document: {
      body:{ dataset:{ playId:id } }, hidden:false, querySelector: () => null,
      addEventListener(name,fn){ events[name] = fn; },
      getElementById: k => k === 'connection' ? status : { addEventListener(name,fn){ events[name] = fn; } },
    },
    location: { origin, replace: path => navigation.push(path) },
    window: { addEventListener(name,fn){ events[name] = fn; } },
    navigator: { sendBeacon: (_,data) => { closes.push(data); return true; } },
  };
  runInNewContext(assets['play-session.mjs'].body,context);
  return { actions, closes, navigation, status, events, response(fn){response=fn;}, tick: () => timer() };
}
const game = harness();
await new Promise(resolve => setImmediate(resolve));
for (const response of [
  () => { throw Error('temporary network failure'); },
  () => new Response(null,{status:503}), () => new Response('bad JSON'),
  () => new Response(null,{status:429}),
]) {
  game.response(response); await game.tick();
  assert.equal(game.status.hidden, false);
  assert.deepEqual(game.closes, []); assert.deepEqual(game.navigation, []);
}
game.response(() => Response.json({ active:true })); await game.tick(); assert.equal(game.status.hidden,true);
game.response(() => Response.json({ error:'PLAY_SESSION_EXPIRED' },{ status:410 })); await game.tick();
assert.deepEqual(game.navigation,['/?view=games']); game.events.pagehide(); assert.equal(game.closes.length,0);
const exiting = harness();
exiting.events.click({preventDefault(){}});
exiting.events.pagehide();
assert.equal(exiting.closes.length,1);
assert.deepEqual(JSON.parse(await exiting.closes[0].text()),{action:'end',id});
console.log('PASS: cached lobby rejection, scoped end/heartbeat, single Play module version, interrupted heartbeat, recovery, confirmed expiry and one scoped exit.');
