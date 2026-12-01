import test from 'node:test';
import assert from 'node:assert/strict';
import {createM40Sound,M40_SOUND_PATHS} from '../ssg72/multi-hot-40/audio.mjs';
import {M40_MOBILE_ASSETS} from '../ssg72/multi-hot-40/mobile-assets.mjs';

class Visibility extends EventTarget{
 hidden=false;
 change(hidden){this.hidden=hidden;this.dispatchEvent(new Event('visibilitychange'));}
}
class Context{
 currentTime=0;nodes=[];gains=[];decodes=0;state='suspended';
 destination={};
 async resume(){this.state='running';}
 async close(){this.state='closed';}
 async decodeAudioData(){this.decodes++;return {duration:120};}
 createGain(){const gain={gain:{value:1},connect(){},disconnect(){}};this.gains.push(gain);return gain;}
 createBufferSource(){const node={connect(gain){this.output=gain;},disconnect(){},start(time,offset){this.offset=offset;this.started=true;},stop(){this.stopped=true;}};this.nodes.push(node);return node;}
}
const settled=()=>new Promise(resolve=>setImmediate(resolve));

test('M40 own clip profile supplies native gains and never substitutes Common Win',async()=>{
 const context=new Context(),reads=[],audio=createM40Sound({makeContext:()=>context,readVerified:async pin=>{reads.push(pin.url);return new Uint8Array([1,2]);}});
 try{
  assert.equal(await audio.play('win'),false);assert.equal(reads.length,0);
  await audio.choose(true);await audio.choose(true);
  assert.equal(context.nodes.length,1);assert.equal(context.gains[0].gain.value,1);
  assert.equal(context.nodes[0].output.gain.value,.6);assert.equal(context.nodes[0].loop,true);
  await audio.play('win');assert.match(reads.at(-1),/\/Sound\/MultiHot40\/Start\/Win\.mp3$/);
  assert.equal(context.nodes.at(-1).output.gain.value,1);
  audio.setVolume(.4);assert.equal(context.gains[0].gain.value,.4);assert.equal(context.nodes[0].output.gain.value,.6);
  for(const path of new Set(Object.values(M40_SOUND_PATHS)))assert.ok(M40_MOBILE_ASSETS.some(pin=>decodeURIComponent(pin.url).endsWith('/Sound/MultiHot40/'+path)),path);
  assert.equal(M40_MOBILE_ASSETS.filter(pin=>pin.url.includes('/Sound/Common/')).length,0);
 }finally{await audio.close();}
});

test('M40 hidden-tab lifecycle stops effects and resumes the consented music position without overriding mute',async()=>{
 const context=new Context(),visibility=new Visibility(),audio=createM40Sound({makeContext:()=>context,visibilityDocument:visibility,readVerified:async()=>new Uint8Array([1])});
 await audio.choose(true);await audio.play('tap');context.currentTime=17;
 visibility.change(true);assert.ok(context.nodes.every(node=>node.stopped));
 const hiddenCount=context.nodes.length;assert.equal(await audio.play('spin'),false);assert.equal(context.nodes.length,hiddenCount);
 visibility.change(false);await settled();assert.equal(context.nodes.length,hiddenCount+1);
 assert.equal(context.nodes.at(-1).offset,17);assert.equal(context.nodes.at(-1).loop,true);
 await audio.setMusicEnabled(false);assert.equal(context.nodes.at(-1).stopped,true);
 const musicOffCount=context.nodes.length;visibility.change(true);visibility.change(false);await settled();assert.equal(context.nodes.length,musicOffCount);
 await audio.setMusicEnabled(true);await audio.choose(false);
 const mutedCount=context.nodes.length;visibility.change(true);visibility.change(false);await settled();assert.equal(context.nodes.length,mutedCount);assert.equal(audio.muted,true);
 await audio.close();visibility.change(true);visibility.change(false);await settled();assert.equal(context.nodes.length,mutedCount);assert.equal(context.state,'closed');
});

test('M40 pending decodes cannot play after hide or close and identical reel-stop bytes decode once',async()=>{
 const context=new Context(),visibility=new Visibility();let releaseSpin;
 const spinBytes=new Promise(resolve=>{releaseSpin=resolve;}),reads=[];
 const audio=createM40Sound({makeContext:()=>context,visibilityDocument:visibility,readVerified:async pin=>{reads.push(pin.url);return pin.url.endsWith('/Buttons/Spin.mp3')?spinBytes:new Uint8Array([1]);}});
 await audio.choose(true);
 const delayed=audio.play('spin');await settled();visibility.change(true);releaseSpin(new Uint8Array([2]));
 assert.equal(await delayed,false);assert.equal(context.nodes.length,1);
 visibility.change(false);await settled();
 const before=context.decodes;await Promise.all([audio.play('stop1'),audio.play('stop2')]);
 assert.equal(context.decodes,before+1);assert.equal(reads.filter(url=>/ReelStop[12]\.mp3$/.test(url)).length,1);
 await audio.close();assert.equal(await audio.play('win'),false);assert.ok(context.nodes.every(node=>node.stopped));
});
