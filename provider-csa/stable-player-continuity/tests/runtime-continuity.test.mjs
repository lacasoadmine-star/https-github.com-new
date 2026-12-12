import test from 'node:test';import assert from 'node:assert/strict';
import {multiGameFixture,cookieJar,stableId}from'./multigame-fixture.mjs';
const posts=f=>f.calls.filter(c=>c.providerSession);
test('actual current Worker launches A/B with one stable Player ID and retains both encrypted GET documents',async()=>{
 const f=await multiGameFixture(),browser=cookieJar();try{
  for(const game of['gamea','gameb']){const r=await f.play(game,browser.header());assert.equal(r.status,303);browser.apply(r);}
  assert.deepEqual(posts(f).map(c=>[c.game,c.playerId]),[['gamea',stableId],['gameb',stableId]]);
  for(let n=0;n<3;n++)for(const game of['gamea','gameb']){const r=await f.get(game,browser.header());assert.equal(r.status,200);assert.match(await r.text(),new RegExp('iframe[^>]*isolated_'+game+'_'));browser.apply(r);}
  assert.equal(posts(f).length,2);assert.equal(f.calls.filter(c=>c.action==='create').length,2);assert.equal(browser.jar.get('sw_session'),'a'.repeat(64));assert(!f.calls.some(c=>/login|register|debit|credit/.test(c.path||'')));
 }finally{await f.runtime.dispose();}
});
test('concurrent A/B responses and delayed A exit never close B or repeat the provider POST',async()=>{
 const f=await multiGameFixture(),browser=cookieJar();try{
  const responses=await Promise.all(['gamea','gameb'].map(game=>f.play(game,browser.header())));for(const r of responses.reverse()){assert.equal(r.status,303);browser.apply(r);}
  const a=[...f.grants.values()].find(g=>g.game==='gamea'),b=[...f.grants.values()].find(g=>g.game==='gameb');
  const ended=await f.session('end',a.id,'gamea',browser.header());assert.equal(ended.status,200);browser.apply(ended);assert.equal(a.state,'ended');assert.equal(b.state,'active');
  const expired=await f.get('gamea',browser.header());assert.doesNotMatch(await expired.text(),/<iframe/);
  const still=await f.get('gameb',browser.header());assert.equal(still.status,200);assert.match(await still.text(),/<iframe/);assert.equal(posts(f).length,2);
 }finally{await f.runtime.dispose();}
});
test('same-game replacement, expired A and revoked Login retain their original refusals without crossing into B',async()=>{
 const f=await multiGameFixture(),browser=cookieJar();try{
  for(const game of['gamea','gameb','gamea']){const r=await f.play(game,browser.header());assert.equal(r.status,303);browser.apply(r);}
  const all=[...f.grants.values()],first=all[0],b=all[1],newA=all[2];assert.equal(first.state,'ended');assert.equal(b.state,'active');assert.equal(newA.state,'active');
  const denied=await f.session('heartbeat',first.id,'gamea',browser.header());assert.equal(denied.status,410);
  newA.expires=0;const gone=await f.get('gamea',browser.header());assert.equal(gone.status,410);assert.doesNotMatch(await gone.text(),/<iframe/);browser.apply(gone);
  const active=await f.get('gameb',browser.header());assert.equal(active.status,200);assert.match(await active.text(),/<iframe/);
  const other=browser.header().replace('a'.repeat(64),'b'.repeat(64)),foreign=await f.get('gameb',other);assert.doesNotMatch(await foreign.text(),/<iframe/);
  f.revoke();const revoked=await f.get('gameb',browser.header());assert.equal(revoked.status,401);assert.doesNotMatch(await revoked.text(),/<iframe/);assert.equal(posts(f).length,3);
 }finally{await f.runtime.dispose();}
});
