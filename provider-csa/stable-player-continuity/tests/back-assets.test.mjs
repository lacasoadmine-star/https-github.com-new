import test from'node:test';import assert from'node:assert/strict';import{readFileSync}from'node:fs';import{gunzipSync}from'node:zlib';import{createHash}from'node:crypto';
import{patchBackNavigationModule}from'../edge/back-continuity.mjs';
const source=JSON.parse(gunzipSync(Buffer.from(readFileSync(new URL('../baseline/provider162.modules.json.gz.b64',import.meta.url),'utf8').trim(),'base64')).toString('utf8'))['assets.mjs'];
const decode=value=>JSON.parse(value.slice('export const assets='.length).trim().replace(/;$/,''));
test('Back transformation changes its handler and cache-version import while preserving every other asset entry',()=>{
 const before=decode(source),after=decode(patchBackNavigationModule(source)),hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
 assert.deepEqual(Object.keys(after),Object.keys(before));let retained=0;
 for(const[name,value]of Object.entries(before))if(!['play-navigation-v2.mjs','play-session-v3.mjs'].includes(name)){assert.equal(hash(after[name]),hash(value),name);retained++;}
 assert(retained>20);assert.doesNotMatch(after['play-navigation-v2.mjs'].body,/void Promise\.resolve\(requestEnd\(\)\)/);assert.match(after['play-navigation-v2.mjs'].body,/onClose\(\)/);assert.match(after['play-navigation-v2.mjs'].body,/win\.location\.replace\(target\.href\)/);
 assert.equal(after['play-session-v3.mjs'].body,before['play-session-v3.mjs'].body.replace('play-navigation-v2.mjs?v=play-document-20261209-r1','play-navigation-v2.mjs?v=stable-player-continuity-v1'));assert.match(after['play-session-v3.mjs'].body,/requestSession\('end'\)/);
 assert.throws(()=>patchBackNavigationModule(source.replace('play-navigation-v2.mjs','renamed-navigation.mjs')),/MISSING/);
 assert.throws(()=>patchBackNavigationModule(patchBackNavigationModule(source)),/DRIFT/);
});
