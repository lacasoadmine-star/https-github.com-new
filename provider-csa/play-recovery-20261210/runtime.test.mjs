import test from'node:test';import assert from'node:assert/strict';
import{playFixture,origin,auth,gamePath}from'./play-fixture.mjs';
const cookie=r=>auth+'; '+r.headers.get('set-cookie').split(';')[0];
test('actual Workers: one rejected provider POST returns to the native lobby; the original failure is retained and never retried',async()=>{
 const f=await playFixture({failure:true});try{
  const r=await f.play();assert.equal(r.status,303);assert.equal(r.headers.get('location'),origin+'/?view=games');assert.match(r.headers.get('set-cookie'),/__Host-sw_play_launch_notice=v1\./);assert.doesNotMatch(await r.text(),/Game unavailable|iframe/);
  assert.equal(f.calls.filter(c=>c.path==='/v1/sessions').length,1);assert.equal(f.calls.filter(c=>c.action==='create').length,1);assert.equal(f.calls.filter(c=>c.action==='open').length,1);assert(!f.calls.some(c=>/debit|credit|demo/.test(c.path||'')));
  const old=f.calls.filter(c=>c.path==='/v1/sessions').length;
  const get=await f.runtime.dispatchFetch(origin+gamePath,{headers:{accept:'text/html',cookie:auth},redirect:'manual'});assert.equal(get.status,303);assert.equal(f.calls.filter(c=>c.path==='/v1/sessions').length,old);
  const asset=await f.runtime.dispatchFetch(origin+'/csa-assets-r3/play-launch-notice-v1.mjs');assert.equal(asset.status,200);assert.match(await asset.text(),/game could not open/);
 }finally{await f.runtime.dispose();}
});
test('actual Workers: the successful private receipt, reload and original ended-grant refusal are unchanged',async()=>{
 const f=await playFixture();try{
  const r=await f.play();assert.equal(r.status,303);assert.equal(r.headers.get('location'),origin+gamePath);assert.doesNotMatch(r.headers.get('set-cookie'),/launch_notice/);
  const cookies=cookie(r);for(let i=0;i<3;i++){const document=await f.runtime.dispatchFetch(origin+gamePath,{headers:{cookie:cookies,accept:'text/html'},redirect:'manual'});assert.equal(document.status,200);assert.match(await document.text(),/<iframe[^>]*isolated-native-token/);}
  assert.equal(f.calls.filter(c=>c.path==='/v1/sessions').length,1);const id=[...f.grants.keys()][0];f.grants.get(id).state='ended';
  const ended=await f.runtime.dispatchFetch(origin+gamePath,{headers:{cookie:cookies,accept:'text/html'},redirect:'manual'});assert.equal(ended.status,410);assert.match(await ended.text(),/Game connection paused/);assert.equal(f.calls.filter(c=>c.path==='/v1/sessions').length,1);
 }finally{await f.runtime.dispose();}
});
test('actual Workers: guests retain original Login continuation with no provider attempt and no notice',async()=>{
 const f=await playFixture({guest:true,failure:true});try{const r=await f.play();assert.equal(r.status,303);assert.match(r.headers.get('location'),/return_to/);assert.equal(r.headers.get('set-cookie'),null);assert.equal(f.calls.filter(c=>c.path==='/v1/sessions').length,0);}finally{await f.runtime.dispose();}
});
