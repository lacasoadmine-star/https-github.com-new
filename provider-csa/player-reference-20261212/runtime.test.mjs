import{test}from'node:test';
import assert from'node:assert/strict';
import{multiGameFixture,cookieJar,stableId}from'../stable-player-continuity/tests/multigame-fixture.mjs';
import{readFile}from'node:fs/promises';
import{fileURLToPath}from'node:url';
const{Miniflare,convertV4MiniflareOptions}=await import(process.env.MINIFLARE_MODULE||'miniflare');
test('actual SEO Worker returns one Superwin identity and retains the original Player request',async()=>{
 const root=fileURLToPath(new URL('./seo/',import.meta.url));let original;
 const options={workers:[{name:'seo-fixture',modulesRoot:root,modules:await Promise.all(['worker.mjs','identity.mjs'].map(async name=>({type:'ESModule',path:root+name,contents:await readFile(root+name,'utf8')}))),compatibilityDate:'2026-12-01',serviceBindings:{PLAYER:async req=>{
  original={url:req.url,cookie:req.headers.get('cookie')};return new Response('<html><head><title>Superwinnbet</title><meta name="description" content="old"><meta name="description" content="older"><link rel="canonical" href="https://nextwin.superwinn.net/"></head><body>Original Player</body></html>',{headers:{'content-type':'text/html','cache-control':'private, no-store'}});
 }}}]};
 const runtime=new Miniflare(convertV4MiniflareOptions?convertV4MiniflareOptions(options):options);try{
  const response=await runtime.dispatchFetch('https://superwinn.net/?view=games',{headers:{cookie:'sw_session='+'a'.repeat(64)}}),html=await response.text();
  assert.equal(response.status,200);assert.equal(response.headers.get('x-superwin-identity'),'20261212-r1');
  assert.equal((html.match(/<title>/g)||[]).length,1);assert.match(html,/<title>Superwin<\/title>/);
  assert.equal((html.match(/name="description"/g)||[]).length,1);assert.equal((html.match(/rel="canonical"/g)||[]).length,1);
  assert.doesNotMatch(html,/seo-title\.js|Superwinnbet/);assert.match(html,/Original Player/);
  assert.equal(original.url,'https://superwinn.net/?view=games');assert.equal(original.cookie,'sw_session='+'a'.repeat(64));
 }finally{await runtime.dispose();}
});
test('one explicit native POST creates one original grant and official session, then GET opens its frame',async()=>{
 const f=await multiGameFixture(),browser=cookieJar();try{
  const start=await f.play('gamea',browser.header());assert.equal(start.status,303,await start.text());browser.apply(start);
  assert.equal(f.calls.filter(c=>c.action==='create').length,1);assert.equal(f.calls.filter(c=>c.action==='open').length,1);
  assert.deepEqual(f.calls.filter(c=>c.providerSession).map(c=>c.playerId),[stableId]);
  const frame=await f.get('gamea',browser.header()),html=await frame.text();
  assert.equal(frame.status,200,html);assert.match(html,/<iframe[^>]+isolated_gamea_/);assert.doesNotMatch(html,/<form class="play"/);
  assert.equal(f.calls.filter(c=>c.providerSession).length,1);
  assert.equal(f.calls.filter(c=>/debit|credit|register|login/.test(c.path||'')).length,0);
 }finally{await f.runtime.dispose();}
});
test('Reload and separate-game Back preserve the existing grants and never create another launch',async()=>{
 const f=await multiGameFixture(),browser=cookieJar();try{
  for(const game of['gamea','gameb']){const start=await f.play(game,browser.header());assert.equal(start.status,303);browser.apply(start);}
  for(const game of['gamea','gameb','gamea']){const frame=await f.get(game,browser.header());assert.equal(frame.status,200);assert.match(await frame.text(),/<iframe/);browser.apply(frame);}
  assert.equal(f.calls.filter(c=>c.providerSession).length,2);assert.equal(browser.jar.get('sw_session'),'a'.repeat(64));
 }finally{await f.runtime.dispose();}
});
