import {M40_MOBILE_ASSETS} from './mobile-assets.mjs';

// These are this title's declarations in MultiHot40.js. A similarly named
// Common sound is not evidence that it has the same bytes.
export const M40_SOUND_PATHS=Object.freeze({
 Background:'Start/Background.mp3',ObjectMove:'Start/ObjectMove.mp3',
 DoubleWin:'Double/Win.mp3',DoubleLose:'Double/Lose.mp3',
 DoubleTake:'Buttons/DoubleTake.mp3',ButtonsDoubleTake:'Buttons/DoubleTake.mp3',
 WinMultiplier:'Start/WinMultiplier.mp3',Win:'Start/Win.mp3',
 BoxReelStop0:'Start/ReelStop1.mp3',BoxReelStop1:'Start/ReelStop2.mp3',
 BoxReelStop2:'Start/ReelStop3.mp3',BoxReelStop3:'Start/ReelStop4.mp3',
 BoxReelStop4:'Start/ReelStop5.mp3',BoxReelStopFast:'Start/ObjectMoveFast.mp3',
 WinCounter:'Start/WinCounter.mp3',ButtonsDefault:'Buttons/Button.mp3',
 WildExplosion:'Start/Wild Explosion.mp3',ButtonsSpin:'Buttons/Spin.mp3'
});
const aliases=Object.freeze({background:'Background',tap:'ButtonsDefault',spin:'ButtonsSpin',
 move:'ObjectMove',fastStop:'BoxReelStopFast',wheel:'WinMultiplier',win:'Win',
 counter:'WinCounter',wild:'WildExplosion',doubleWin:'DoubleWin',doubleLose:'DoubleLose',
 doubleTake:'DoubleTake',stop1:'BoxReelStop0',stop2:'BoxReelStop1',stop3:'BoxReelStop2',
 stop4:'BoxReelStop3',stop5:'BoxReelStop4'});

// Starts only after a sound choice. Reads and decodes are deduplicated; failed
// clips never fall through to generated replacements.
export function createM40Sound({readVerified,assets=M40_MOBILE_ASSETS,
 makeContext=()=>new AudioContext(),visibilityDocument=globalThis.document,onError=()=>{}}){
 if(typeof readVerified!=='function'||!Array.isArray(assets))throw Error('M40_AUDIO_ASSET_READER');
 let context=null,gain=null,muted=true,closed=false,background=null,generation=0,volume=1;
 let hidden=!!visibilityDocument?.hidden,musicEnabled=true,backgroundOffset=0;
 const buffers=new Map(),sources=new Set();
 function pin(name){
  const canonical=aliases[name]||name,path=M40_SOUND_PATHS[canonical];
  const source=path&&assets.find(p=>decodeURIComponent(new URL(p.url).pathname).endsWith('/Sound/MultiHot40/'+path));
  if(!source)throw Error('M40_UNKNOWN_NATIVE_SOUND');return {source,canonical};
 }
 function halt({preserveBackground=false}={}){
  generation++;
  if(preserveBackground&&background){const {offset,startedAt,buffer}=background;
   const elapsed=Math.max(0,(context.currentTime||0)-startedAt);
   backgroundOffset=buffer.duration>0?(offset+elapsed)%buffer.duration:0;
  }else if(!preserveBackground)backgroundOffset=0;
  for(const item of sources){try{item.source.stop();}catch{}item.source.disconnect?.();item.gain.disconnect?.();}
  sources.clear();background=null;
 }
 async function play(name,{loop=false,offset=0}={}){
  if(closed||muted||hidden||!context)return false;
  const version=generation,{source:p,canonical}=pin(name),isBackground=canonical==='Background';
  if(isBackground&&(!musicEnabled||background))return !!background;
  const activeContext=context;
  if(!buffers.has(p.sha256))buffers.set(p.sha256,Promise.resolve().then(()=>readVerified(p)).then(bytes=>activeContext.decodeAudioData(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength))));
  const pending=buffers.get(p.sha256);let buffer;
  try{buffer=await pending;}catch(error){if(buffers.get(p.sha256)===pending)buffers.delete(p.sha256);throw error;}
  if(closed||muted||hidden||version!==generation||(isBackground&&!musicEnabled))return false;
  if(isBackground&&background)return true;
  const node=context.createBufferSource(),clipGain=context.createGain();
  // Native canvas defaults are1; MultiHot40 overrides Background to0.6.
  clipGain.gain.value=isBackground?.6:1;node.buffer=buffer;node.loop=loop;
  node.connect(clipGain);clipGain.connect(gain);
  const startOffset=buffer.duration>0?Math.max(0,offset)%buffer.duration:0;
  const item={source:node,gain:clipGain,buffer,offset:startOffset,startedAt:context.currentTime||0};
  sources.add(item);if(isBackground)background=item;
  node.onended=()=>{sources.delete(item);node.disconnect?.();clipGain.disconnect?.();if(background===item)background=null;};
  try{node.start(0,startOffset);}catch(error){node.onended();throw error;}return true;
 }
 async function restoreBackground(){
  if(closed||muted||hidden||!context||!musicEnabled)return false;
  await context.resume();if(closed||muted||hidden)return false;
  return play('background',{loop:true,offset:backgroundOffset});
 }
 async function choose(enabled){
  if(closed)return false;muted=!enabled;if(muted){halt();return true;}
  if(!context){context=makeContext();gain=context.createGain();gain.gain.value=volume;gain.connect(context.destination);}
  if(hidden)return true;
  await context.resume();if(closed||muted||hidden)return false;
  if(musicEnabled&&!background)await restoreBackground();return true;
 }
 function stop(){halt();}
 function setVolume(value){if(!Number.isFinite(value)||value<0||value>1)throw Error('M40_VOLUME_RANGE');volume=value;if(gain)gain.gain.value=value;}
 async function setMusicEnabled(enabled){
  musicEnabled=!!enabled;
  if(!musicEnabled&&background){const item=background;background=null;backgroundOffset=0;try{item.source.stop();}catch{}sources.delete(item);item.source.disconnect?.();item.gain.disconnect?.();}
  if(musicEnabled)return restoreBackground();return true;
 }
 function visibilityChanged(){
  hidden=!!visibilityDocument.hidden;
  if(hidden){halt({preserveBackground:true});return;}
  void restoreBackground().catch(onError);
 }
 visibilityDocument?.addEventListener?.('visibilitychange',visibilityChanged);
 async function close(){
  if(closed)return;closed=true;muted=true;
  visibilityDocument?.removeEventListener?.('visibilitychange',visibilityChanged);
  halt();buffers.clear();if(context)await context.close();
 }
 return Object.freeze({choose,play,stop,setVolume,setMusicEnabled,close,get muted(){return muted;},get musicEnabled(){return musicEnabled;}});
}
