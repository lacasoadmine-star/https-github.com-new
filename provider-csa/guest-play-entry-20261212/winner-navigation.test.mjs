import test from 'node:test';
import assert from 'node:assert/strict';
import { winnerLinks } from '../restore-games-20261215/winner-telegram.mjs';
import { winnerCaption } from '../restore-games-20261215/hourly.mjs';
import { formatEtb } from '../restore-games-20261215/live-results.mjs';

const game = { title: 'Example', status: 'available', id: 'csa_5', playPath: '/games/csa_5', accountPath: '/games/csa_5' };
const row = (amount_minor, second = 1) => ({
  player: '23****888', amount_minor, played_at: '2026-12-19T00:00:0' + second + 'Z', game
});
function reply(period, winners, order) {
  return Response.json({ period, currency: 'ETB', winners, order });
}
function fixture(t) {
  const jobs = [];
  const saved = { fetch: globalThis.fetch, window: globalThis.window, document: globalThis.document };
  t.after(() => Object.assign(globalThis, saved));
  globalThis.window = new EventTarget();
  globalThis.document = new EventTarget();
  globalThis.fetch = (url, options) => new Promise(resolve => jobs.push({ url, options, resolve }));
  return jobs;
}

test('coalesces public reads, keeps repeated masks and rejects mismatched destinations', async t => {
  const jobs = fixture(t);
  const { readWinners } = await import('../restore-games-20261215/live-results.mjs?shared');
  const first = readWinners('day');
  assert.equal(first, readWinners('day'));
  assert.equal(jobs.length, 1);
  assert.equal(jobs[0].options.credentials, 'omit');
  assert.equal(jobs[0].url, '/api/csa/winners?period=day');
  jobs[0].resolve(reply('day', [
    row(156), row(200), { ...row(521), player: 'visible' }, row(0),
    { ...row(530), game: { ...game, playPath: '/games/csa_4' } },
    { ...row(230), game: { ...game, accountPath: 'https://example.invalid/' } }
  ]));
  assert.deepEqual((await first).winners, [row(200), row(156)]);
  assert.equal((await readWinners('day')).winners.length, 2);
  assert.equal(jobs.length, 1);
  assert.equal(formatEtb(2134751), '21,347.51 ETB');
  assert.equal(formatEtb(1200), '12 ETB');
  const recent = readWinners('day', 'recent');
  assert.equal(jobs[1].url, '/api/csa/winners?period=day&order=recent');
  jobs[1].resolve(reply('day', [row(500), row(100, 2)], 'recent'));
  assert.deepEqual((await recent).winners, [row(100, 2), row(500)]);
  const wrong = readWinners('month');
  jobs[2].resolve(reply('day', [row(1)]));
  await assert.rejects(wrong);
  await assert.rejects(readWinners('unknown'));
  assert.equal(jobs.length, 3);
});

test('a stale reply or an open row cannot retain a different period or launch destination', async t => {
  const jobs = fixture(t);
  const { watchResults } = await import('../restore-games-20261215/live-results.mjs?controls');
  let shown, active, expanded = false;
  const view = watchResults({
    initial: 'month', status: {}, retry: new EventTarget(), busy() {},
    visible: () => true, held: () => expanded, select: key => { active = key; },
    render(list, key) { shown = [key, list[0]?.amount_minor]; expanded = false; }
  });
  view.choose('day');
  jobs[1].resolve(reply('day', [row(503)]));
  jobs[0].resolve(reply('month', [row(604)]));
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(shown, ['day', 503]);
  expanded = true;
  view.choose('month');
  assert.equal(active, 'month');
  assert.equal(expanded, false);
  assert.deepEqual(shown, ['month', 604]);
  assert.equal(jobs.length, 2);
  view.choose('live');
  view.dispose();
  jobs[2].resolve(reply('day', [row(502)], 'recent'));
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(shown, ['live', undefined]);
});

test('weekly and lifetime game counts never replace individual wins or another selection', async t => {
  const jobs = fixture(t);
  const {watchResults, readWinners} = await import('../restore-games-20261215/live-results.mjs?week');
  let selected, rows;
  const view = watchResults({
    initial: 'week', status: {}, retry: new EventTarget(), busy() {},
    visible: () => true, held: () => false,
    select: v => { selected = v; }, render: data => { rows = data; }
  });
  view.choose('week-games');
  assert.deepEqual(jobs.map(j => j.url), ['/api/csa/winners?period=week', '/api/csa/winners?period=week&order=games']);
  const rank = { ...row(550), paid_rounds: 8, last_paid_at: row(550).played_at };
  jobs[1].resolve(reply('week', [rank], 'games'));
  jobs[0].resolve(reply('week', [row(800)]));
  await new Promise(setImmediate);
  assert.equal(selected, 'week-games');
  assert.deepEqual(rows, [rank]);
  view.choose('week');
  assert.deepEqual(rows, [row(800)]);
  view.choose('all-games');
  assert.deepEqual(rows, []);
  assert.equal(jobs[2].url, '/api/csa/winners?period=all&order=games');
  jobs[2].resolve(reply('all', [rank, rank], 'games'));
  await new Promise(setImmediate);
  assert.deepEqual(rows, []);
  await assert.rejects(readWinners('day','games'));
  await assert.rejects(readWinners('week','recent'));
  view.dispose();
});

test('hourly winner headings target the live list and leave unrelated caption links alone', async () => {
  const fixture = [
    "const mock={inline_keyboard:[[{text:'Superwin Games',url:'https://superwinn.net/'}]]};",
    "export function brandCaption(raw){const caption=raw.replace('https://superwinn.net/', 'Superwin');",
    " const caption_entities=[{type:'text_link',offset:caption.indexOf('Superwin'),length:8,url:'https://superwinn.net/'}];",
    ' return caption_entities.length?{caption,caption_entities}:{caption};',
    '}'
  ].join('\n');
  const source = winnerLinks(fixture);
  assert.throws(() => winnerLinks(source));
  assert.match(source, /Live Winners/);
  const { brandCaption } = await import('data:text/javascript,' + encodeURIComponent(source));
  const result = brandCaption(winnerCaption('', Date.now()));
  const [winner, main] = result.caption_entities;
  assert.equal(result.caption.slice(winner.offset, winner.offset + winner.length), 'TOP WINNERS');
  assert.equal(winner.url, 'https://superwinn.net/?view=winners');
  assert.equal(main.url, 'https://superwinn.net/');
  assert.equal(brandCaption('Support https://superwinn.net/').caption_entities.length, 1);
});
