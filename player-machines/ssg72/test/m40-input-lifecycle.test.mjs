import test from 'node:test';
import assert from 'node:assert/strict';
import {bindM40Inputs} from '../multi-hot-40/inputs.mjs';

const flush=()=>new Promise(resolve=>setImmediate(resolve));
function fixture(){
 const document=new EventTarget(),win=new EventTarget(),canvas=new EventTarget(),root=new EventTarget();
 const timers=new Map();let serial=0,spins=0,focused=true,target='spin',settings=0;
 document.visibilityState='visible';document.hasFocus=()=>focused;document.defaultView=win;root.ownerDocument=document;
 win.setInterval=callback=>{const id=++serial;timers.set(id,callback);return id;};win.clearInterval=id=>timers.delete(id);
 canvas.setAttribute=()=>{};canvas.setPointerCapture=()=>{};
 const controls=bindM40Inputs({root,canvas,rounds:{snapshot:()=>({phase:'READY'}),spin:()=>{spins++;}},
  renderer:{hit:()=>target,setAccount(){}},bets:{show(){}},audio:{muted:true,play:async()=>{},choose:async()=>{}},
  onSettings:()=>{settings++;},onAuto(){},onQuick(){}});
 const emit=(node,type,fields={})=>{const event=new Event(type,{cancelable:true});for(const[k,v]of Object.entries(fields))Object.defineProperty(event,k,{value:v});node.dispatchEvent(event);};
 return {controls,document,win,canvas,timers,emit,get spins(){return spins;},get settings(){return settings;},
  press(){emit(canvas,'pointerdown',{button:0,pointerId:1,clientX:0,clientY:0});},target(value){target=value;},focus(value){focused=value;}};
}

test('hiding a held SPIN stops repetition and returning cannot restart it',async()=>{
 const f=fixture();f.press();await flush();assert.equal(f.spins,1);assert.equal(f.timers.size,1);
 const staleTick=[...f.timers.values()][0];f.document.visibilityState='hidden';f.emit(f.document,'visibilitychange');
 assert.equal(f.timers.size,0);staleTick();f.emit(f.canvas,'keydown',{code:'Space',repeat:false});await flush();assert.equal(f.spins,1);
 f.document.visibilityState='visible';f.emit(f.document,'visibilitychange');await flush();assert.equal(f.timers.size,0);assert.equal(f.spins,1);f.controls.close();
});
test('blur, navigation and opening another control cancel held financial input',async()=>{
 for(const event of ['blur','pagehide']){const f=fixture();f.press();await flush();f.focus(false);f.emit(f.win,event);assert.equal(f.timers.size,0);f.controls.close();}
 const f=fixture();f.press();await flush();f.target('menu');f.press();await flush();assert.equal(f.timers.size,0);assert.equal(f.spins,1);assert.equal(f.settings,1);f.controls.close();
});
test('a queued pointer action cannot place a round after the page becomes hidden',async()=>{
 const f=fixture();f.press();f.document.visibilityState='hidden';f.emit(f.document,'visibilitychange');await flush();assert.equal(f.spins,0);assert.equal(f.timers.size,0);f.controls.close();
});
