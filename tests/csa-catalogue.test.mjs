import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const linksCode = await readFile(new URL('../apps/player/src/pages/provider-demo-links.js', import.meta.url), 'utf8');
const linksURL = 'data:text/javascript;base64,' + Buffer.from(linksCode).toString('base64');
const { providerLinks } = await import(linksURL);
const code = (await readFile(new URL('../apps/player/src/pages/csa-catalogue.js', import.meta.url), 'utf8')).replace('"./provider-demo-links.js"', JSON.stringify(linksURL));
const { prepareCatalogue, filterCatalogue } = await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'));
const row = (id, studio='other', extra={}) => ({game_id:String(id), name:'Test '+id, studio, studio_name:studio, category:'slots', ...extra});
test('4,000 target preserves every priority title', () => {
  const games = Array.from({length:4400}, (_,i)=>row(i));
  games.push(row('s','smartsoft'),row('p','pragmaticplay'));
  const r = prepareCatalogue({total:4402,games});
  assert.equal(r.games.length,4000);
  assert.equal(r.available,4402);
  assert.equal(r.priorityCount,2);
  assert.deepEqual(r.games.slice(0,2).map(g=>g.game_id),['s','p']);
});
test('never discards priority titles even when target is exceeded', () => {
  const games=Array.from({length:4001},(_,i)=>row(i,'pragmaticplay'));
  games.push(row('other'));
  const r=prepareCatalogue({games});
  assert.equal(r.games.length,4001);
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

test('discovery claims cannot enable play', () => {
  const r=prepareCatalogue({games:[row('local:one','smartsoft',{id_kind:'local_discovery',status:'active',demo:true,source_url:'https://www.smartsoftgaming.com/games/jetx'})]});
  assert.equal(r.games[0].status,'pending_review');
  assert.equal(r.games[0].id_kind,'local_discovery');
});
test('bundled discovery metadata is unique and pending review', async () => {
  const p=JSON.parse(await readFile(new URL('../apps/player/public/catalogues/provider-discovery.json',import.meta.url),'utf8'));
  assert.equal(p.total,p.games.length);
  assert.equal(new Set(p.games.map(g=>g.game_id)).size,p.total);
  assert.ok(p.games.every(g=>g.status==='pending_review' && g.id_kind==='local_discovery' && g.demo===false));
  assert.equal(prepareCatalogue(p).games.length,p.total);
});

test('published links are fixed to provider demo targets, not imported URLs', () => {
  const g={studio:'smartsoft',game_id:'local:smartsoft:multi-hot-5',id_kind:'local_discovery',demo_url:'https://evil.example/'};
  const r=providerLinks(g);
  assert.equal(r.status,'published_url_only');
  const url=new URL(r.demo);
  assert.equal(url.hostname,'eu-server.ssgportal.com');
  assert.equal(url.searchParams.get('GameName'),'MultiHot5');
  assert.equal(url.searchParams.get('Token'),'DEMO');
  assert.equal(providerLinks({...g,game_id:'local:smartsoft:__proto__'}).demo,'');
  assert.equal(providerLinks({...g,id_kind:'catalogue'}).demo,'');
  assert.equal(providerLinks({...g,studio:'untrusted'}).demo,'');
});
test('all mapped launch targets correspond to bundled records; no gameplay verification claims', async () => {
  const p=JSON.parse(await readFile(new URL('../apps/player/public/catalogues/provider-discovery.json',import.meta.url),'utf8'));
  const rows=prepareCatalogue(p).games;
  const linked=rows.map(providerLinks).filter(g=>g.demo);
  assert.equal(linked.filter(g=>g.status==='published_url_only').length,22);
  assert.equal(linked.filter(g=>g.status==='published_demo_page').length,7);
  assert.ok(linked.every(g=>new URL(g.demo).protocol==='https:'));
  assert.ok(rows.every(g=>g.status==='pending_review'));
});
test('player home, casino and new games route mount the catalogue', async () => {
  const boot=await readFile(new URL('../apps/player/src/boot.ts',import.meta.url),'utf8');
  const nav=await readFile(new URL('../apps/player/index.html',import.meta.url),'utf8');
  assert.ok(boot.includes('["/player","/player/casino","/player/csa-catalogue"].includes(current)'));
  assert.ok(nav.includes('href="/player/csa-catalogue"'));
});
