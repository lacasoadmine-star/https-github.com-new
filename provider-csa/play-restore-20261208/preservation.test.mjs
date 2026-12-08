import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {createHash} from 'node:crypto';
import {assets as before} from '../releases/etb-20261208/assets.mjs';
import {assets as after} from '../releases/play-restored-20261207/assets.mjs';
test('restoring Play preserves every unrelated served asset and all twenty-five unrelated modules',()=>{
 const plan=JSON.parse(readFileSync(new URL('./plan.json',import.meta.url)));
 for(const [name,asset]of Object.entries(before))if(!['play-session.mjs','play-heartbeat.mjs'].includes(name))assert.deepEqual(after[name],asset,name);
 assert.equal(Object.keys(after).length,19);assert.equal('play-heartbeat.mjs'in after,false);
 assert.equal(createHash('sha256').update(after['play-session.mjs'].body).digest('hex'),'828cb4e5c59919eb26d6e03f8f06930a023ae7c2ad4f74cf81a8024a75e89df6');
 let preserved=0;for(const module of plan.after){const body=readFileSync(new URL('../releases/play-restored-20261207/'+module.name,import.meta.url));assert.equal(createHash('sha256').update(body).digest('hex'),module.sha256,module.name);if(!plan.changedModules.includes(module.name)){assert.equal(module.sha256,plan.before.find(x=>x.name===module.name).sha256,module.name);preserved++;}}
 assert.equal(preserved,25);assert.equal(plan.mainModule,'player-services/entry.mjs');
});
