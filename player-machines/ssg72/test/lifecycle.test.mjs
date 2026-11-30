import test from 'node:test';
import assert from 'node:assert/strict';
import {installNativePresentationLifecycle} from '../lifecycle.mjs';
import {createM40Renderer} from '../multi-hot-40/renderer.mjs';
test('native lifecycle silences blur, hidden and pagehide; focus cannot resume a hidden view',()=>{
 const document=new EventTarget(),window=new EventTarget(),calls=[];document.hidden=false;document.hasFocus=()=>true;
 const life=installNativePresentationLifecycle({document,window,audio:{setSuspended:value=>calls.push(['audio',value])},renderer:{pause:()=>calls.push(['pause']),resume:()=>calls.push(['resume'])}});
 window.dispatchEvent(new Event('blur'));assert.equal(life.suspended,true);assert.deepEqual(calls.at(-1),['audio',true]);
 document.hidden=true;document.dispatchEvent(new Event('visibilitychange'));window.dispatchEvent(new Event('focus'));assert.equal(life.suspended,true);
 document.hidden=false;document.dispatchEvent(new Event('visibilitychange'));assert.equal(life.suspended,false);assert.deepEqual(calls.at(-1),['audio',false]);
 window.dispatchEvent(new Event('pagehide'));assert.equal(life.suspended,true);window.dispatchEvent(new Event('pageshow'));assert.equal(life.suspended,false);life.close();const count=calls.length;window.dispatchEvent(new Event('focus'));assert.equal(calls.length,count);
});
test('M40 uses one paused presentation clock; a ten-second hidden interval cannot finish a spin',()=>{
 let time=0,tick,presented=0;const noop=()=>{},context=new Proxy({},{get:()=>noop,set:()=>true}),canvas={getContext:()=>context,getBoundingClientRect:()=>({left:0,top:0,width:1363,height:740})};
 const view=createM40Renderer({canvas,art:{draw:noop,background:noop},now:()=>time,requestFrame:fn=>{tick=fn;return 1;},cancelFrame:noop,onPresented:()=>presented++});
 view.present({roundId:'same-accepted-round',grid:Array.from({length:4},()=>['seven','bell','grapes','watermelon','lemon']),wheelMultiplier:2,finalWin:'0.00'});
 time=100;view.pause();time=10100;view.paint();assert.equal(presented,0);view.resume();time=10400;tick(time);assert.equal(presented,0);time=11300;tick(time);assert.equal(presented,1);view.close();
});
