import test from 'node:test';import assert from 'node:assert/strict';
import {createGameHeartbeat} from './heartbeat.mjs';
const settle=async()=>{for(let i=0;i<6;i++)await Promise.resolve();};
function fixture({random=()=>0,check=async()=>{},count=1}={}){
 let now=0,visible=true,id=0,calls=0;const timers=new Map();
 const clocks=Array.from({length:count},()=>createGameHeartbeat({check:async force=>{calls++;await check(force);},isVisible:()=>visible,now:()=>now,random,setTimer:(fn,delay)=>{const key=++id;timers.set(key,{fn,at:now+delay});return key;},clearTimer:key=>timers.delete(key)}));
 return{clocks,timers,calls:()=>calls,hide(){visible=false;clocks.forEach(c=>c.pause());},show(){visible=true;clocks.forEach(c=>c.wake());},async advance(ms){const end=now+ms;for(;;){const next=[...timers].filter(([,t])=>t.at<=end).sort((a,b)=>a[1].at-b[1].at)[0];if(!next)break;now=next[1].at;timers.delete(next[0]);next[1].fn();await settle();}now=end;await settle();},now:()=>now};
}
test('1000 active fixtures use at most three checks per minute instead of five, and no hidden-tab polling',async()=>{
 const f=fixture({count:1000});f.clocks.forEach(c=>c.start());await settle();assert.equal(f.calls(),1000);await f.advance(60000);assert.equal(f.calls(),3000);
 f.hide();await f.advance(300000);assert.equal(f.calls(),3000);assert.equal(f.timers.size,0);
 f.show();await settle();assert.equal(f.calls(),4000);f.clocks.forEach(c=>c.stop());assert.equal(f.timers.size,0);
});
test('restoring focus, network and visibility together shares one check and never overlaps an in-flight check',async()=>{
 let finish;const f=fixture({check:()=>new Promise(resolve=>finish=resolve)}),c=f.clocks[0];c.start();c.wake();c.wake();assert.equal(f.calls(),1);finish();await settle();c.wake();c.wake();assert.equal(f.calls(),1);
 await f.advance(4000);c.wake();c.wake();c.wake();assert.equal(f.calls(),2);finish();await settle();c.stop();
});
test('resuming a recently hidden document schedules one bounded fresh check',async()=>{
 const f=fixture(),c=f.clocks[0];c.start();await settle();await f.advance(1000);f.hide();f.show();f.show();await settle();assert.equal(f.calls(),1);assert.equal(f.timers.size,1);await f.advance(2000);assert.equal(f.calls(),2);c.stop();
});
test('a freshly verified game document does not duplicate the server check during startup',async()=>{
 const f=fixture(),c=f.clocks[0];
 c.start({verified:true});c.wake();c.wake();
 assert.equal(f.calls(),0);
 await f.advance(2999);assert.equal(f.calls(),0);
 await f.advance(1);assert.equal(f.calls(),1);
 assert.equal(f.timers.size,1);
 c.stop();assert.equal(f.timers.size,0);
});
test('jitter spreads clients, and a stopped or hidden in-flight check cannot restart its timer',async()=>{
 let value=0;const f=fixture({count:3,random:()=>value++/2});f.clocks.forEach(c=>c.start());await settle();assert.deepEqual([...f.timers.values()].map(t=>t.at),[25000,27500,30000]);f.clocks.forEach(c=>c.stop());await f.advance(100000);assert.equal(f.calls(),3);
 let finish;const pending=fixture({check:()=>new Promise(resolve=>finish=resolve)}),c=pending.clocks[0];c.start();pending.hide();finish();await settle();assert.equal(pending.timers.size,0);c.stop();pending.show();assert.equal(pending.calls(),1);
});
