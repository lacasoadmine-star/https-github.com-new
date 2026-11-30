import test from 'node:test';
import assert from 'node:assert/strict';
import {buildRelease,RELEASE,OWNED} from './build-release.mjs';
import {releasePins as baseline} from '../resume72-20261129/release/habesha-r3-release-pins.mjs';
test('R4 is lossless, valid at the actual launcher boundary and preserves all 244 media/control assets',async()=>{
 const r=await buildRelease(),m=JSON.parse(r.pins.games.find(x=>x.gameId==='habesha_fortune_5_native').inlineManifest);
 assert.equal(r.preservedAssets,244);assert.equal(r.resources.length,6);assert.equal(r.pins.retained.games.at(-1).release,'zplay-native-machines-20261129-habesha-r3');
 assert.deepEqual(r.pins.retained.games.slice(0,-1),baseline.retained.games);
 assert.equal(m.release,RELEASE);assert.equal(r.pinModule.name,'native72dedicatedr1/release-pins.mjs');
 assert.ok(r.pinModule.bytes-35135<7790,'the existing Worker byte budget remains enforced');
 assert.ok(m.htmlTemplate.includes('/'+RELEASE+'/controller.mjs'));assert.ok(!m.htmlTemplate.includes('Play Demo'));
 assert.equal(r.productionTransactions,0);assert.equal(r.deployed,false);
 for(const n of OWNED)assert.equal(m.assets[n].type,'application/javascript; charset=utf-8');
});
