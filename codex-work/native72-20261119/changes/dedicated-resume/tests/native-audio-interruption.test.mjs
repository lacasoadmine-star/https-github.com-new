import test from 'node:test';
import assert from 'node:assert/strict';
import {SoundEngine} from '../shared/native-audio.mjs';

const deferred=()=>{let resolve;const promise=new Promise(done=>{resolve=done;});return {promise,resolve};};
function fixture(t,state='suspended'){
 const original=Object.getOwnPropertyDescriptor(globalThis,'AudioContext');
 Object.defineProperty(globalThis,'AudioContext',{value:function AudioContext(){},configurable:true,writable:true});
 t.after(()=>{if(original)Object.defineProperty(globalThis,'AudioContext',original);else delete globalThis.AudioContext;});
 const resumed=deferred(),starts=[],audio=new SoundEngine();
 const gain=()=>({gain:{setValueAtTime(){},linearRampToValueAtTime(){},setTargetAtTime(){}},connect(node){return node;},disconnect(){}});
 const context={state,currentTime:0,resume:()=>resumed.promise,close:async()=>{},createGain:gain,
  createBufferSource(){return{connect(node){return node;},disconnect(){},stop(){},start(time,offset){starts.push({name:this.buffer.name,time,offset});}};}};
 audio.context=context;audio.master=gain();audio.audioReady=true;
 audio.samples.set('tap',{name:'tap',duration:1});audio.samples.set('reel-loop',{name:'reel-loop',duration:4});
 audio.nativeBank={oneShotReels:true};audio.audioSamples={'tap':'unused','reel-loop':'unused'};
 t.after(()=>audio.dispose());return {audio,context,resumed,starts};
}

for(const state of ['suspended','interrupted'])test(state+' context cannot queue stale sound effects or reel samples',t=>{
 const {audio,starts}=fixture(t,state);
 assert.equal(audio.playSample('tap'),false);
 audio.event('start');audio.event('reel-stop');
 assert.equal(starts.length,0);assert.equal(audio.nodes.size,0);
});

test('a delayed browser resume does not block unlock and restores only the current active reel',async t=>{
 const {audio,context,resumed,starts}=fixture(t);
 audio.wantReels();await audio.unlock();
 assert.equal(starts.length,0,'no node can wait on an interrupted context');
 context.state='running';resumed.resolve();await Promise.resolve();await Promise.resolve();
 assert.equal(starts.length,1);assert.equal(starts[0].name,'reel-loop');
 assert.equal(audio.nodes.size,1);
});

for(const changed of ['hidden','muted','stopped','replaced'])test('late browser resume cannot restart '+changed+' playback',async t=>{
 const {audio,context,resumed,starts}=fixture(t);
 audio.wantReels();await audio.unlock();
 if(changed==='hidden')audio.setSuspended(true);
 if(changed==='muted')audio.toggle();
 if(changed==='stopped')audio.stop('reels');
 if(changed==='replaced')audio.context={...context,state:'running'};
 context.state='running';resumed.resolve();await Promise.resolve();await Promise.resolve();
 assert.equal(starts.length,0);assert.equal(audio.nodes.size,0);
});
