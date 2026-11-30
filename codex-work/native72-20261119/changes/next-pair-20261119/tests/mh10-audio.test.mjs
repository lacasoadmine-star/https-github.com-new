import test from 'node:test';
import assert from 'node:assert/strict';
import {createAudio} from '../mh10/audio.mjs';
const names={'Background.mp3':'background.mp3','Spin.mp3':'spin.mp3','Win.mp3':'win.mp3','Button.mp3':'button.mp3'};
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};};
const turn=()=>new Promise(resolve=>setImmediate(resolve));
async function fixture(){
 const clips=[];
 class Clip{
  constructor(src){this.src=src;this.currentTime=0;this.paused=true;this.plays=0;this.pauses=0;this.queue=[];clips.push(this);}
  play(){this.plays++;const next=this.queue.shift();return Promise.resolve(next).then(()=>{this.paused=false;});}
  pause(){this.pauses++;this.paused=true;}
 }
 const audio=await createAudio({names,AudioClass:Clip});return {audio,clips,Clip};
}

test('MH10 audio uses only its own existing asset prefix and starts silent',async()=>{
 const f=await fixture();assert.equal(f.clips.length,1);assert.equal(f.clips[0].src,'/zplay74/multi-hot-10/assets/background.mp3');assert.equal(f.clips[0].plays,0);assert.equal(f.audio.play('Spin.mp3'),null);
 const calls=[];await createAudio({AudioClass:f.Clip,fetcher:async url=>{calls.push(url);return {ok:true,json:async()=>names};}});assert.deepEqual(calls,['/zplay74/multi-hot-10/assets/sounds.json']);
});

test('suspension resumes the same music and effect at their retained offsets',async()=>{
 const {audio,clips}=await fixture();audio.set(true,true);const spin=audio.play('Spin.mp3');await turn();
 clips[0].currentTime=12.75;spin.currentTime=1.125;audio.setSuspended(true);
 assert.equal(clips[0].paused,true);assert.equal(spin.paused,true);assert.equal(audio.diagnostics().activeEffects,1);
 audio.setSuspended(false);await turn();assert.equal(clips.length,2);assert.equal(clips[0].plays,2);assert.equal(spin.plays,2);assert.equal(clips[0].currentTime,12.75);assert.equal(spin.currentTime,1.125);assert.equal(spin.paused,false);
 spin.onended();assert.equal(audio.diagnostics().activeEffects,0);
});

test('a receipt arriving while hidden queues its sound without playback and mute discards it',async()=>{
 const {audio,clips}=await fixture();audio.set(true,false);audio.setSuspended(true);const queued=audio.play('Spin.mp3');assert.equal(queued.plays,0);
 audio.setSuspended(false);await turn();assert.equal(queued.plays,1);
 audio.setSuspended(true);const cancelled=audio.play('Win.mp3');audio.set(false,false);audio.setSuspended(false);await turn();
 assert.equal(cancelled.plays,0);assert.equal(queued.paused,true);assert.equal(audio.diagnostics().activeEffects,0);assert.equal(clips.length,3);
});

test('late play completions cannot restart suspended, muted or disposed media',async()=>{
 for(const end of ['suspend','mute','dispose']){
  const {audio,clips}=await fixture(),gate=deferred();clips[0].queue.push(gate.promise);audio.set(true,true);
  if(end==='suspend')audio.setSuspended(true);else if(end==='mute')audio.set(false,false);else audio.dispose();
  gate.resolve();await turn();assert.equal(clips[0].paused,true,end);
  if(end==='dispose'){audio.set(true,true);assert.equal(audio.play('Win.mp3'),null);assert.equal(clips.length,1);}
 }
});

test('stopping the spin sample leaves music and unrelated effects intact',async()=>{
 const {audio,clips}=await fixture();audio.set(true,true);const spin=audio.play('Spin.mp3'),win=audio.play('Win.mp3');await turn();
 audio.stop('Spin.mp3');assert.equal(spin.paused,true);assert.equal(win.paused,false);assert.equal(clips[0].paused,false);assert.equal(audio.diagnostics().activeEffects,1);
 audio.stop();assert.equal(win.paused,true);assert.equal(clips[0].paused,true);assert.equal(audio.diagnostics().activeEffects,0);
});

test('a blocked autoplay promise can retry on the next gesture without duplicating media',async()=>{
 const {audio,clips}=await fixture();const blocked=Object.assign(Error('gesture required'),{name:'NotAllowedError'});clips[0].queue.push(Promise.reject(blocked));audio.set(true,true);await turn();assert.equal(clips[0].plays,1);
 audio.unlock();await turn();assert.equal(clips.length,1);assert.equal(clips[0].plays,2);assert.equal(clips[0].paused,false);
});
