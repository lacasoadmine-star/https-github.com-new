import test from 'node:test';import assert from 'node:assert/strict';
import {canonicalNavigation,LEGACY_PLAYER_HOST} from './player-navigation.mjs';
test('public Worker navigation reaches the one canonical router without changing its request',async()=>{
 for(const [path,init] of [['/',{}],['/games/csa_58069',{}],['/games/csa_58069',{method:'POST',body:'mode=real'}],['/_player/session-transfer/issue?challenge=fixture',{}]]){
  const request=new Request('https://'+LEGACY_PLAYER_HOST+path,init);let seen;
  const app=canonicalNavigation({fetch(){throw Error('duplicate dashboard');}});
  const result=await app.fetch(request,{PLAYER_CANONICAL_ROUTER:{fetch(r){seen=r;return new Response('router');}}},{});
  assert.equal(seen,request);assert.equal(await result.text(),'router');
 }
});
test('existing API, callback, asset and heartbeat requests retain their exact bodies and cookies',async()=>{
 for(const path of ['/api/me','/api/login','/api/register','/api/csa/wallet','/_player/presence','/csa-assets-r3/player-services.mjs']){
  const request=new Request('https://'+LEGACY_PLAYER_HOST+path,{method:'POST',headers:{cookie:'fixture-existing-session','content-type':'application/json'},body:'original-body'});let seen;
  const app=canonicalNavigation({fetch(r){seen=r;return new Response('native',{status:202});}});
  const result=await app.fetch(request,{PLAYER_CANONICAL_ROUTER:{fetch(){throw Error('callback redirected');}}},{});
  assert.equal(seen,request);assert.equal(await seen.text(),'original-body');assert.equal(seen.headers.get('cookie'),'fixture-existing-session');assert.equal(result.status,202);
 }
});
test('canonical service calls pass through without a Worker-to-router loop',async()=>{
 const request=new Request('https://superwinn.net/',{headers:{accept:'text/html'}});let seen;
 const result=await canonicalNavigation({fetch(r){seen=r;return new Response('single native dashboard');}}).fetch(request,{PLAYER_CANONICAL_ROUTER:{fetch(){throw Error('loop');}}},{});
 assert.equal(seen,request);assert.equal(await result.text(),'single native dashboard');
});
