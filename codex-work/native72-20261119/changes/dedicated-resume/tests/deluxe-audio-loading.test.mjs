import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';

// Real Deluxe loading/playback code, with in-memory audio and HTTP resources.
// No browser, account, production endpoint, or wallet is involved.
const bank={effects:{spin:'spin.mp3',tap:'tap.mp3'},background:'music.mp3',backgroundGain:.2};
const deferred=()=>{let resolve;const promise=new Promise(done=>{resolve=done;});return {promise,resolve};};
async function fixture(response){
 const calls=[],starts=[],modules=new Map();
 const fetch=async url=>{const name=new URL(url).pathname.split('/').at(-1);calls.push(name);return response(name,calls);};
 const context=vm.createContext({URL,fetch,performance:{now:()=>0},AudioContext:class {constructor(){throw Error('Unexpected audio context creation');}}});
 async function load(name){
  if(modules.has(name))return modules.get(name);
  const url=name==='native-audio.mjs'?new URL('../shared/'+name,import.meta.url):new URL('../games/deluxe/'+name,import.meta.url);
  const module=new vm.SourceTextModule(await readFile(url,'utf8'),{context,initializeImportMeta(meta){meta.url=url.href;}});
  modules.set(name,module);await module.link(specifier=>load(specifier.split('/').at(-1)));return module;
 }
 const module=await load('mh5deluxe-audio.mjs');await module.evaluate();const audio=new module.namespace.MultiHot5DeluxeAudio();
 const audioContext={state:'running',currentTime:0,async decodeAudioData(value){return value;},createBufferSource(){return{loop:false,connect(node){return node;},disconnect(){},start(time,offset){starts.push({sample:this.buffer.name,time,offset});},stop(){this.onended?.();}};},createGain(){return{connect(node){return node;},disconnect(){},gain:{value:1,setValueAtTime(value){this.value=value;},setTargetAtTime(value){this.value=value;},linearRampToValueAtTime(value){this.value=value;},cancelScheduledValues(){},cancelAndHoldAtTime(){}}};}};
 audio.context=audioContext;audio.master=audioContext.createGain();
 return {audio,calls,starts,context:audioContext};
}
const ok=name=>name==='mh5deluxe-audio.json'?{ok:true,json:async()=>bank}:{ok:true,arrayBuffer:async()=>({name,duration:name==='music.mp3'?200:4})};

test('a failed bank request can recover on the next load without duplicating an in-flight request',async()=>{
 const first=deferred();let attempts=0;
 const f=await fixture(name=>name==='mh5deluxe-audio.json'&&++attempts===1?first.promise:ok(name));
 const a=f.audio.preload(),b=f.audio.preload();assert.equal(a,b);assert.equal(f.calls.length,1);
 first.resolve({ok:false});assert.equal(await a,false);
 assert.equal(await f.audio.preload(),true);
 assert.equal(f.calls.filter(name=>name==='mh5deluxe-audio.json').length,2);
 assert.equal(f.audio.samples.size,2);
});

test('a partial effect load retries only missing clips and retains decoded clips',async()=>{
 let fail=true;const f=await fixture(name=>name==='spin.mp3'&&fail?{ok:false}:ok(name));
 assert.equal(await f.audio.preload(),false);const tap=f.audio.samples.get('tap');assert.ok(tap);
 fail=false;assert.equal(await f.audio.preload(),true);assert.equal(f.audio.samples.get('tap'),tap);
 assert.equal(f.calls.filter(name=>name==='tap.mp3').length,1);
 assert.equal(f.calls.filter(name=>name==='spin.mp3').length,2);
 const before=f.calls.length;assert.equal(await f.audio.preload(),true);assert.equal(f.calls.length,before);
});

test('a later unlock retries failed music while a hidden view stays silent',async()=>{
 let fail=true;const f=await fixture(name=>name==='music.mp3'&&fail?{ok:false}:ok(name));
 f.audio.playbackSuspended=true;f.audio.backgroundEnabled=true;
 assert.equal(await f.audio.preloadBackground(),false);assert.equal(f.audio.backgroundBuffer,null);
 fail=false;await f.audio.unlock();assert.equal(await f.audio.preloadBackground(),true);
 assert.equal(f.calls.filter(name=>name==='music.mp3').length,2);
 assert.equal(f.audio.nodes.size,0);assert.equal(f.starts.length,0);
 f.audio.setSuspended(false);
 assert.equal(f.starts.filter(item=>item.sample==='music.mp3').length,1);
});

test('late decoded audio cannot restart a cancelled spin or a disposed game',async()=>{
 const clip=deferred();const f=await fixture(name=>name==='spin.mp3'?clip.promise:ok(name));
 f.audio.event('start');const loading=f.audio.preload();f.audio.setSuspended(true);f.audio.stop('reels');
 clip.resolve(ok('spin.mp3'));assert.equal(await loading,true);assert.equal(f.audio.nodes.size,0);
 f.audio.setSuspended(false);assert.equal(f.starts.filter(item=>item.sample==='spin.mp3').length,0);
 f.audio.disposed=true;assert.equal(await f.audio.preload(),false);
 const discarded=deferred(),g=await fixture(name=>name==='spin.mp3'?discarded.promise:ok(name));
 const late=g.audio.preload();g.audio.disposed=true;discarded.resolve(ok('spin.mp3'));
 assert.equal(await late,false);assert.equal(g.audio.samples.size,0);assert.equal(g.starts.length,0);
});

test('a paused win keeps its offset until the browser audio context actually resumes',async()=>{
 const f=await fixture(ok),resume=deferred();f.audio.samples.set('win',{name:'win',duration:6});
 f.audio.win(5);f.context.currentTime=2;f.audio.setSuspended(true);
 f.context.state='interrupted';f.context.resume=()=>resume.promise;
 f.audio.setSuspended(false);assert.equal(f.audio.nodes.size,0);assert.equal(f.audio.pausedSamples.length,1);
 f.context.state='running';resume.resolve();await new Promise(setImmediate);
 const wins=f.starts.filter(item=>item.sample==='win');assert.equal(wins.length,2);assert.equal(wins[1].offset,2);
 assert.equal(f.audio.pausedSamples.length,0);await f.audio.unlock();
 assert.equal(f.starts.filter(item=>item.sample==='win').length,2);
});

test('cancelling a win while browser resume is pending prevents its delayed replay',async()=>{
 const f=await fixture(ok),resume=deferred();f.audio.samples.set('win',{name:'win',duration:6});
 f.audio.win(5);f.context.currentTime=2;f.audio.setSuspended(true);
 f.context.state='suspended';f.context.resume=()=>resume.promise;f.audio.setSuspended(false);
 f.audio.stop('win');f.context.state='running';resume.resolve();await new Promise(setImmediate);
 assert.equal(f.audio.pausedSamples.length,0);assert.equal(f.starts.filter(item=>item.sample==='win').length,1);
});
