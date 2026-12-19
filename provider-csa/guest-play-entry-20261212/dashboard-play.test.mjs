import test from 'node:test';
import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';
import {cataloguePageControls, dashboardCards, restoreCataloguePlay}
  from '../restore-games-20261215/catalogue-controls-fix.mjs';

const notice = "header.before(block('div','sw-notice',button('promotions','5% daily cashback','news')));";
const hidden = "const details=card.querySelector('.restored-game-details');if(details)details.hidden=true;";

test('dashboard leaves guest and signed-in submits with the native Play form', () => {
  const code = cataloguePageControls(notice + '\n  const smsField=null;');
  const listeners = [];
  const target = {addEventListener: type => listeners.push(type)};
  runInNewContext(code, {document: target, window: target, style: {textContent: ''},
    header: {before() {}}, block() {}, svg() {return '';}});
  assert.ok(!listeners.includes('submit'));
  assert.doesNotMatch(code, /sw-launch-status|beginPlay|pending-play|replaceWith/);
});

test('featured Play keeps its route and grid covers keep just their detail action', () => {
  const hero = "const play=createPlayForm(g.playPath,'Play · ETB','csa-hero-play');play.querySelector('button').setAttribute('aria-label','Play · ETB · '+g.title);";
  const output = dashboardCards(hero + '\n' + hidden);
  const path = '/games/csa_58059';
  const calls = [];
  const cover = {open: true};
  const nodes = new Set([cover]);
  const details = {remove() {nodes.delete(details);}};
  nodes.add(details);
  runInNewContext(output, {
    g: {playPath: path, title: 'JetX'},
    createPlayForm: (...args) => {
      calls.push(args);
      return {querySelector: () => ({setAttribute() {}})};
    },
    card: {querySelector: selector => selector === '.restored-game-details' ? details : null},
  });
  assert.deepEqual(calls, [[path, 'Play · ETB', 'csa-hero-play']]);
  assert.deepEqual([...nodes], [cover]);
  assert.equal(dashboardCards(output), output);
});

test('an unknown dashboard export is never silently rewritten', () => {
  assert.throws(() => restoreCataloguePlay({'worker.mjs': 'unreviewed'}), /Recheck/);
  assert.equal(dashboardCards('other module'), 'other module');
});
