import {M40_ASSETS} from './assets.mjs';
// Audio starts only from the user's sound choice. Every source is pinned;
// failed/missing assets are an error rather than replaced synthetic sounds.
export function createM40Sound({readVerified,makeContext=()=>new AudioContext()}){
 if(typeof readVerified!=='function')throw Error('M40_AUDIO_ASSET_READER');
 let context=null,gain=null,muted=true,closed=false,background=null,generation=0,volume=.7,suspended=false,backgroundOffset=0,backgroundStart=null;
 const buffers=new Map(),sources=new Set();
 const names={tap:'/Buttons/Button.mp3',spin:'/Buttons/Spin.mp3',move:'/Start/ObjectMoveFast.mp3',wheel:'/Start/WinMultiplier.mp3',win:'/Sound/Common/Start/Win.mp3',background:'/Start/Background.mp3'};
 function pin(name){const tail=names[name]||(/^stop[1-5]$/.test(name)?'/Start/ReelStop'+name.slice(4)+'.mp3':null);const source=tail&&M40_ASSETS.find(p=>p.url.endsWith(tail));if(!source)throw Error('M40_UNKNOWN_NATIVE_SOUND');return source;}
 async function play(name,{loop=false}={}){
  if(closed||muted||suspended||!context)return false;const version=generation,p=pin(name);
  if(!buffers.has(p.sha256))buffers.set(p.sha256,Promise.resolve(readVerified(p)).then(bytes=>context.decodeAudioData(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength))));
  let buffer;try{buffer=await buffers.get(p.sha256);}catch(error){buffers.delete(p.sha256);throw error;}
  if(closed||muted||suspended||version!==generation)return false;
  const source=context.createBufferSource();source.buffer=buffer;source.loop=loop;source.connect(gain);sources.add(source);source.onended=()=>sources.delete(source);source.startedAt=context.currentTime;source.offset=loop&&buffer.duration?backgroundOffset%buffer.duration:0;source.start(0,source.offset);if(loop)background=source;return true;
 }
 function stop(){if(background?.buffer?.duration&&context)backgroundOffset=(background.offset+Math.max(0,context.currentTime-background.startedAt))%background.buffer.duration;generation++;backgroundStart=null;for(const source of sources){try{source.stop();}catch{}source.disconnect?.();}sources.clear();background=null;}
 function startBackground(){if(backgroundStart)return backgroundStart;const loading=play('background',{loop:true});backgroundStart=loading;void loading.finally(()=>{if(backgroundStart===loading)backgroundStart=null;}).catch(()=>{});return loading;}
 function setSuspended(value){value=!!value;if(suspended===value)return;suspended=value;if(value){stop();void context?.suspend?.().catch(()=>{});}else if(context&&!muted&&!closed)void context.resume().then(()=>startBackground()).catch(()=>{});}
 async function choose(enabled){if(closed)return false;muted=!enabled;if(muted){stop();return true;}if(!context){context=makeContext();gain=context.createGain();gain.gain.value=volume;gain.connect(context.destination);}await context.resume();if(closed||muted||suspended)return false;if(!background)await startBackground();return true;}
 function setVolume(value){if(!Number.isFinite(value)||value<0||value>1)throw Error('M40_VOLUME_RANGE');volume=value;if(gain)gain.gain.value=value;}
 async function close(){if(closed)return;closed=true;muted=true;stop();buffers.clear();if(context)await context.close();}
 return Object.freeze({choose,play,stop,setSuspended,setVolume,close,get muted(){return muted;}});
}
