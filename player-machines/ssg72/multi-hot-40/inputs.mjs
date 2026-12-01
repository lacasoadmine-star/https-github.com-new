// Scoped native hit targets; no global keyboard handler or background wagers.
export function bindM40Inputs({root,canvas,rounds,renderer,bets,audio,onSettings,onAuto,onQuick}){
 if([onSettings,onAuto,onQuick].some(v=>typeof v!=='function'))throw Error('M40_PER_TITLE_CONTROL_CONTRACT_REQUIRED');
 const document=root.ownerDocument,events=new AbortController(),win=document.defaultView;let hold=null,closed=false;
 const interactive=()=>!closed&&document.visibilityState!=='hidden'&&document.hasFocus?.()!==false;
 const stopHold=()=>{win.clearInterval(hold);hold=null;};
 const emitError=error=>root.dispatchEvent(new CustomEvent('m40-control-error',{detail:{message:error.message}}));
 const invoke=fn=>Promise.resolve().then(fn).catch(emitError);
 const spin=()=>invoke(()=>{if(!interactive()){stopHold();return;}void audio.play(rounds.snapshot().phase==='READY'?'spin':'tap').catch(emitError);return rounds.spin();});
 canvas.addEventListener('pointerdown',event=>{
  if(!interactive()||event.button!==0)return;const name=renderer.hit(event.clientX,event.clientY),phase=rounds.snapshot().phase;
  if(name!=='spin')stopHold();
  if(name==='sound'){void audio.choose(audio.muted).then(()=>renderer.setAccount({muted:audio.muted})).catch(emitError);return;}
  if(name==='spin'){event.preventDefault();spin();stopHold();hold=win.setInterval(spin,1200);canvas.setPointerCapture?.(event.pointerId);return;}
  if(phase!=='READY')return;
  void audio.play('tap').catch(emitError);
  if(name==='bet')bets.show(rounds.snapshot().bet);
  if(name==='menu')invoke(onSettings);if(name==='auto')invoke(onAuto);if(name==='quick')invoke(onQuick);
 },{signal:events.signal});
 canvas.addEventListener('pointermove',event=>renderer.setAccount({hover:renderer.hit(event.clientX,event.clientY)}),{signal:events.signal});
 for(const name of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(name,stopHold,{signal:events.signal});
 win.addEventListener('blur',stopHold,{signal:events.signal});
 document.addEventListener('visibilitychange',()=>{if(!interactive())stopHold();},{signal:events.signal});
 win.addEventListener('pagehide',stopHold,{signal:events.signal});
 canvas.tabIndex=0;canvas.setAttribute('aria-label','Multi Hot40 cabinet. Press Space to spin; press again to stop the current animation.');
 canvas.addEventListener('keydown',event=>{if(interactive()&&event.code==='Space'&&!event.repeat){event.preventDefault();spin();}},{signal:events.signal});
 return Object.freeze({close(){if(closed)return;closed=true;stopHold();events.abort();}});
}
