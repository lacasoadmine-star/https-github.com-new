import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const code = await readFile(new URL('../apps/player/src/pages/csa-catalogue.js', import.meta.url), 'utf8');
const { prepareCatalogue, filterCatalogue } = await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'));
const row = (id, studio='other', extra={}) => ({game_id:String(id), name:'Test '+id, studio, studio_name:studio, category:'slots', ...extra});
test('2,000 target preserves every priority title', () => {
  const games = Array.from({length:2400}, (_,i)=>row(i));
  games.push(row('s','smartsoft'),row('p','pragmaticplay'));
  const r = prepareCatalogue({total:2402,games});
  assert.equal(r.games.length,2000);
  assert.equal(r.available,2402);
  assert.equal(r.priorityCount,2);
  assert.deepEqual(r.games.slice(0,2).map(g=>g.game_id),['s','p']);
});
test('never discards priority titles even when target is exceeded', () => {
  const games=Array.from({length:2001},(_,i)=>row(i,'pragmaticplay'));
  games.push(row('other'));
  const r=prepareCatalogue({games});
  assert.equal(r.games.length,2001);
  assert.ok(r.games.every(g=>g.studio==='pragmaticplay'));
});
test('invalid records and duplicate IDs do not create cards', () => {
  const r=prepareCatalogue({games:[null,{},row('valid'),row('valid'),row('missing','')]});
  assert.equal(r.games.length,1);
  assert.equal(r.rejected,4);
  assert.equal(r.sourceTotal,null);
  assert.throws(()=>prepareCatalogue({}),/games array/);
});
test('non-HTTPS or credential-bearing images are discarded', () => {
  const r=prepareCatalogue({games:[row('one','other',{images:{portrait:'javascript:alert(1)',square:'https://user:pass@example.com/x',landscape:'https://example.com/ok.png'}}),row('two','other',{images:{portrait:'http://example.com/x'}})]});
  assert.equal(r.games[0].image,'https://example.com/ok.png');
  assert.equal(r.games[1].image,'');
});
test('provider, category, search and demo flags are exact', () => {
  const r=prepareCatalogue({games:[row('one','smartsoft',{name:'JetX',category:'crash',demo:true}),row('two','pragmaticplay',{demo:'true'})]});
  assert.equal(filterCatalogue(r.games,'jetx','smartsoft','crash').length,1);
  assert.equal(filterCatalogue(r.games,'','smartsoft','slots').length,0);
  assert.equal(r.games[0].demo,true);
  assert.equal(r.games[1].demo,false);
});
