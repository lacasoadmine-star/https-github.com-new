import test from 'node:test';import assert from 'node:assert/strict';
import{playFixture,origin,auth,gamePath}from'./play-fixture.mjs';
const currentRelease=Boolean(process.env.CSA_PLAY_FIXTURE_MODULE_DIR);
const cookies=r=>auth+'; '+r.headers.getSetCookie().map(value=>value.split(';')[0]).join('; ');
test('actual Worker POST redirects to the private GET document; reload/back never repeats create/open/provider POST',async()=>{
 const f=await playFixture();try{
  const launched=await f.play();assert.equal(launched.status,303);assert.equal(launched.headers.get('location'),origin+gamePath);assert.match(launched.headers.get('cache-control'),/private, no-store/);assert.match(launched.headers.get('set-cookie'),/HttpOnly/);
  const cookie=cookies(launched);for(let i=0;i<3;i++){const response=await f.runtime.dispatchFetch(origin+gamePath,{redirect:'manual',headers:{cookie,accept:'text/html'}});assert.equal(response.status,200);const html=await response.text();assert.match(html,/<iframe[^>]*isolated-native-token/);if(currentRelease){assert.match(html,/sandbox="allow-scripts allow-same-origin allow-forms allow-pointer-lock allow-orientation-lock"/);assert.doesNotMatch(html,/player-v236\/presence/);}assert.match(response.headers.get('set-cookie'),/Max-Age=35\d\d|Max-Age=3600/);}
  assert.equal(f.calls.filter(c=>c.action==='create').length,1);assert.equal(f.calls.filter(c=>c.action==='open').length,1);assert.equal(f.calls.filter(c=>c.path==='/v1/sessions').length,1);assert(!f.calls.some(c=>/debit|credit|demo/.test(c.path||'')));
  const id=[...f.grants.keys()][0],beat=await f.runtime.dispatchFetch(origin+'/api/csa/play-session',{method:'POST',headers:{origin,cookie,referer:origin+gamePath,'content-type':'application/json'},body:JSON.stringify({action:'heartbeat',id})});assert.equal(beat.status,200);assert.match(beat.headers.get('set-cookie'),/HttpOnly/);
  f.grants.get(id).state='ended';const ended=await f.runtime.dispatchFetch(origin+gamePath,{redirect:'manual',headers:{cookie,accept:'text/html'}});assert.equal(ended.status,410);assert.doesNotMatch(await ended.text(),/<iframe/);assert.equal(f.calls.filter(c=>c.path==='/v1/sessions').length,1);
 }finally{await f.runtime.dispose();}
});
test('tampered/cross-player cookies, direct GET, HEAD and prefetch cannot replay a launch',async()=>{
 const f=await playFixture();try{
  const launched=await f.play(),cookie=cookies(launched);const before=f.calls.length;
  for(const header of[auth,cookie.replace('a'.repeat(64),'b'.repeat(64)),cookie.replace(/(__Host-sw_play_(?:resume_v1|grant_v2_[a-f0-9-]+)=)/g,'$1BAD')]){const r=await f.runtime.dispatchFetch(origin+gamePath,{redirect:'manual',headers:{cookie:header,accept:'text/html'}});assert.equal(r.status,currentRelease?200:303);if(currentRelease){assert.equal(r.headers.get('location'),null);assert.doesNotMatch(await r.text(),/<iframe/);}}
  for(const init of[{method:'HEAD'},{headers:{purpose:'prefetch',accept:'text/html',cookie}}]){const r=await f.runtime.dispatchFetch(origin+gamePath,init);assert.equal(r.status,200);}
  assert.equal(f.calls.length,before);
 }finally{await f.runtime.dispose();}
});
test('provider refusal remains visible with one attempt; guests keep original Login flow',async()=>{
 for(const guest of[false,true]){const f=await playFixture({failure:true,guest});try{const r=await f.play();assert.equal(r.status,guest?303:502);if(guest)assert.match(r.headers.get('location'),/return_to/);else{assert.match(await r.text(),/Game unavailable|<form method="post" action="\/games\/csa_fixture"/);assert.equal(r.headers.get('set-cookie'),null);}assert.equal(f.calls.filter(c=>c.path==='/v1/sessions').length,guest?0:1);}finally{await f.runtime.dispose();}}
});
