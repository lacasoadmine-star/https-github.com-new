import {M40_ASSETS} from './assets.mjs';
// Audio starts only from the user's sound choice. Every source is pinned;
// failed/missing assets are an error rather than replaced synthetic sounds.
export function createM40Sound({readVerified,makeContext=()=>new AudioContext()}){
 if(typeof readVerified!=='function')throw Error('M40_AUDIO_ASSET_READER');
 let context=null,gain=null,muted=true,closed=false,background=null,generation=0,volume=.7;
 const buffers=new Map(),sources=new Set();
 const names={tap:'/Buttons/Button.mp3',spin:'/Buttons/Spin.mp3',move:'/Start/ObjectMoveFast.mp3',wheel:'/Start/WinMultiplier.mp3',win:'/Sound/Common/Start/Win.mp3',background:'/Start/Background.mp3'};
 function pin(name){const tail=names[name]||(/^stop[1-5]$/.test(name)?'/Start/ReelStop'+name.slice(4)+'.mp3':null);const source=tail&&M40_ASSETS.find(p=>p.url.endsWith(tail));if(!source)throw Error('M40_UNKNOWN_NATIVE_SOUND');return source;}
 async function play(name,{loop=false}={}){
  if(closed||muted||!context)return false;const version=generation,p=pin(name);
  if(!buffers.has(p.sha256))buffers.set(p.sha256,Promise.resolve(readVerified(p)).then(bytes=>context.decodeAudioData(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength))));
  let buffer;try{buffer=await buffers.get(p.sha256);}catch(error){buffers.delete(p.sha256);throw error;}
  if(closed||muted||version!==generation)return false;
  const source=context.createBufferSource();source.buffer=buffer;source.loop=loop;source.connect(gain);sources.add(source);source.onended=()=>sources.delete(source);source.start();if(loop)background=source;return true;
 }
 function stop(){generation++;for(const source of sources){try{source.stop();}catch{}source.disconnect?.();}sources.clear();background=null;}
 async function choose(enabled){if(closed)return false;muted=!enabled;if(muted){stop();return true;}if(!context){context=makeContext();gain=context.createGain();gain.gain.value=volume;gain.connect(context.destination);}await context.resume();if(closed||muted)return false;if(!background)await play('background',{loop:true});return true;}
 function setVolume(value){if(!Number.isFinite(value)||value<0||value>1)throw Error('M40_VOLUME_RANGE');volume=value;if(gain)gain.gain.value=value;}
 async function close(){if(closed)return;closed=true;muted=true;stop();buffers.clear();if(context)await context.close();}
 return Object.freeze({choose,play,stop,setVolume,close,get muted(){return muted;}});
}
