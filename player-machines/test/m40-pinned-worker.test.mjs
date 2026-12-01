import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createM40PinnedPresentationHandler} from '../ssg72/multi-hot-40/pinned-worker.mjs';
const source=JSON.stringify({schema:'superwin/m40-native-client-configuration/v1',manifest:[],files:{}}),raw=new TextEncoder().encode(source);
const pin={url:'https://raw.githubusercontent.com/lacasoadmine-star/https-github.com-new/'+'a'.repeat(40)+'/player-machines/ssg72/multi-hot-40/release/client-config.json',bytes:raw.length,sha256:createHash('sha256').update(raw).digest('hex')};
test('M40 pinned loader fetches one exact immutable public configuration and retains unrelated routes',async()=>{
 let reads=0,fetches=0,writes=0;const cache=new Map(),env={OLD70_ART:{get:async key=>{reads++;return cache.get(key)??null},put:async(key,value)=>{writes++;cache.set(key,value)}}};
 const handle=createM40PinnedPresentationHandler(pin,{fetchArtifact:async url=>{assert.equal(url,pin.url);fetches++;return new Response(raw)}});
 assert.equal(await handle(new Request('https://site/games/hot_foxy_20'),env),null);assert.equal(reads,0);
 assert.equal((await handle(new Request('https://site/native-ui/m40/r1/missing?url=https://evil.test'),env)).status,404);
 assert.equal((await handle(new Request('https://site/native-ui/m40/r1/missing'),env)).status,404);assert.equal(fetches,1);assert.equal(writes,1);
});
test('M40 pinned loader refuses modified cache bytes without using a remote fallback',async()=>{
 let fetches=0;const handle=createM40PinnedPresentationHandler(pin,{fetchArtifact:async()=>{fetches++;return new Response(raw)}});
 const response=await handle(new Request('https://site/native-ui/m40/r1/'),{OLD70_ART:{get:async()=>new Uint8Array(raw.length),put:async()=>assert.fail('Corrupt configuration was cached')}});
 assert.equal(response.status,503);assert.equal(fetches,0);
});
test('M40 pinned loader bounds source bytes and refuses external repository configurations',async()=>{
 assert.throws(()=>createM40PinnedPresentationHandler({...pin,url:pin.url.replace('lacasoadmine-star','elsewhere')}),/CONFIGURATION_PIN/);
 let writes=0;const handle=createM40PinnedPresentationHandler(pin,{fetchArtifact:async()=>new Response(new Uint8Array(raw.length+1))});
 assert.equal((await handle(new Request('https://site/native-ui/m40/r1/'),{OLD70_ART:{get:async()=>null,put:async()=>writes++}})).status,503);assert.equal(writes,0);
});
