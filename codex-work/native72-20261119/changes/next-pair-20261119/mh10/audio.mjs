// Event names and media are unchanged from this game's original sound manifest.
// Pausing retains each HTMLAudioElement's currentTime; no account API is used.
export async function createAudio({fetcher=globalThis.fetch,AudioClass=globalThis.Audio,names=null}={}){
 const assetBase='/zplay74/multi-hot-10/assets/';
 if(!names){const response=await fetcher(assetBase+'sounds.json');if(!response.ok)throw Error('AUDIO_MANIFEST_UNAVAILABLE');names=await response.json();}
 if(!names||typeof names['Background.mp3']!=='string')throw Error('AUDIO_MANIFEST_INVALID');
 const active=new Set();let effects=false,musicOn=false,suspended=false,disposed=false;
 const music=make('Background.mp3',true);
 function make(name,background=false){
  const clip=new AudioClass(assetBase+names[name]);clip.loop=background;
  const entry={name,clip,background,playing:false,cancelled:false,epoch:0};
  if(!background){active.add(entry);clip.onended=()=>release(entry);clip.onerror=()=>release(entry);}
  return entry;
 }
 const wanted=entry=>!disposed&&!entry.cancelled&&(entry.background?musicOn:effects&&active.has(entry));
 const allowed=entry=>wanted(entry)&&!suspended;
 function pause(entry){entry.epoch++;entry.playing=false;entry.clip.pause();}
 function release(entry){if(entry.cancelled)return;entry.cancelled=true;pause(entry);active.delete(entry);entry.clip.onended=null;entry.clip.onerror=null;}
 function resume(entry){
  if(!allowed(entry)){pause(entry);return;}
  if(entry.playing)return;
  const epoch=++entry.epoch;entry.playing=true;
  try{
   Promise.resolve(entry.clip.play()).then(()=>{
    // A play promise can resolve after visibility or preference changed.
    // Never let that completion restart a cancelled or suspended sample.
    if(!allowed(entry))entry.clip.pause();
   }).catch(error=>{
    if(entry.epoch!==epoch)return;entry.playing=false;
    if(!entry.background&&error?.name!=='NotAllowedError')release(entry);
   });
  }catch(error){entry.playing=false;if(!entry.background&&error?.name!=='NotAllowedError')release(entry);}
 }
 function reconcile(){resume(music);for(const entry of active)resume(entry);}
 return {
  set(nextEffects,nextMusic){
   if(disposed)return;effects=!!nextEffects;musicOn=!!nextMusic;
   if(!effects)for(const entry of [...active])release(entry);
   reconcile();
  },
  play(name){if(disposed||!effects||typeof names[name]!=='string')return null;const entry=make(name);resume(entry);return entry.clip;},
  setSuspended(value){if(disposed)return;suspended=!!value;reconcile();},
  unlock(){if(!disposed)reconcile();},
  stop(name){
   if(!name)pause(music);
   for(const entry of [...active])if(!name||entry.name===name)release(entry);
  },
  dispose(){if(disposed)return;disposed=true;pause(music);for(const entry of [...active])release(entry);},
  diagnostics(){return {effects,musicOn,suspended,disposed,activeEffects:active.size,musicPlaying:music.playing,offsets:[...active].map(entry=>({name:entry.name,time:entry.clip.currentTime}))};}
 };
}
