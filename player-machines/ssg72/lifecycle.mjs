// Browser lifecycle shared only where the native controls pause on blur/hide.
// This module has no game math, requests, outcomes, account or wallet access.
export function installNativePresentationLifecycle({document,window,audio,renderer,stopAuto=()=>{},stopHold=()=>{}}){
 const events=new (window.AbortController||AbortController)();let closed=false,hidden=!!document.hidden,focused=document.hasFocus?.()!==false,pageHidden=false,suspended=null;
 function update(){if(closed)return;const next=hidden||!focused||pageHidden;if(next===suspended)return;suspended=next;if(next){stopAuto();stopHold();renderer.pause();}else renderer.resume();audio.setSuspended(next);}
 document.addEventListener('visibilitychange',()=>{hidden=!!document.hidden;update();},{signal:events.signal});
 window.addEventListener('blur',()=>{focused=false;update();},{signal:events.signal});
 window.addEventListener('focus',()=>{focused=true;hidden=!!document.hidden;update();},{signal:events.signal});
 window.addEventListener('pagehide',()=>{pageHidden=true;update();},{signal:events.signal});
 window.addEventListener('pageshow',()=>{pageHidden=false;hidden=!!document.hidden;focused=document.hasFocus?.()!==false;update();},{signal:events.signal});update();
 return Object.freeze({get suspended(){return suspended;},close(){if(closed)return;closed=true;events.abort();stopAuto();stopHold();renderer.pause();audio.setSuspended(true);}});
}
