import test from 'node:test';import assert from 'node:assert/strict';
import {withVideoNavigation,navigationAsset} from './wrapper.mjs';
test('only a native Player presentation receives the navigation module and keeps its security policy',async()=>{
 const html='<head></head><script src="/zplay-player-20261119-play-now-r1/player-app.mjs"></script>';
 let calls=0;const handler=withVideoNavigation({scheduled(){},async fetch(){calls++;return new Response(html,{headers:{'content-type':'text/html','content-security-policy':"default-src 'self'",etag:'old','content-length':String(html.length)}});}},'client();');
 const r=await handler.fetch(new Request('https://fixture/_csa/presentation?path=/',{method:'POST',body:'source'}));
 assert.equal(calls,1);assert.equal(r.headers.get('content-security-policy'),"default-src 'self'");assert.equal(r.headers.get('content-length'),null);assert.equal(r.headers.get('cache-control'),'private, no-store');assert((await r.text()).includes(navigationAsset));assert.equal(typeof handler.scheduled,'function');
});
test('games, wallet callbacks and staff documents pass through once without modification',async()=>{
 for(const path of ['/games/csa_fixture','/api/csa/wallet','/api/csa/play-session','/_csa/presentation?path=/']){
  let calls=0;const body=path.startsWith('/_')?'<head></head><script src="/assets/agent-reference-v2134.js"></script>':'unchanged';
  const handler=withVideoNavigation({async fetch(request){calls++;assert.equal(await request.text(),'original');return new Response(body,{headers:{'content-type':'text/html','x-original':'retained'}});}},'client();');
  const r=await handler.fetch(new Request('https://fixture'+path,{method:'POST',body:'original'}));assert.equal(await r.text(),body);assert.equal(calls,1);assert.equal(r.headers.get('x-original'),'retained');
 }
});
test('the new static module never calls the retained financial handler',async()=>{const handler=withVideoNavigation({fetch(){assert.fail('No upstream read');}},'client();');const r=await handler.fetch(new Request('https://fixture/csa-assets-r3/video-navigation.mjs'));assert.equal(await r.text(),'client();');assert.match(r.headers.get('content-type'),/javascript/);});
