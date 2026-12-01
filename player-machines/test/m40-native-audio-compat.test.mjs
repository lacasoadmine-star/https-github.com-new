import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
test('native M40 sound aliases decode a media instance once and retain both completion callbacks',async()=>{
 let decodes=0,finish;class Media{constructor(){this.parent={name:'M40 clip'};}_decode(source,callback){decodes++;finish=callback;}}
 runInNewContext(await readFile(new URL('../ssg72/multi-hot-40/native-audio-compat.js',import.meta.url),'utf8'),{PIXI:{sound:{webaudio:{WebAudioMedia:Media}}},WeakMap});
 const clip=new Media(),callbacks=[];clip._decode(new ArrayBuffer(1),()=>callbacks.push(1));clip._decode(new ArrayBuffer(1),()=>callbacks.push(2));
 assert.equal(decodes,1);finish(null,clip.parent);assert.deepEqual(callbacks,[1,2]);clip._decode(new ArrayBuffer(1),()=>callbacks.push(3));assert.equal(decodes,1);assert.deepEqual(callbacks,[1,2,3]);
 const failed=new Media();failed._decode(new ArrayBuffer(1),()=>{});finish(Error('bad bytes'));failed._decode(new ArrayBuffer(1),()=>{});assert.equal(decodes,3);
});
