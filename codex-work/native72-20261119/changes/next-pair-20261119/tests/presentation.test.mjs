import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {Presentation} from '../mh10/presentation.mjs';
import {portraitGeometry} from '../mh10/portrait.mjs';
import {expansionColumns} from '../safari/expansion.mjs';

function browserClock(t){
 let now=1000,id=0;const frames=new Map(),timers=new Map(),previous=[];
 const values={performance:{now:()=>now},requestAnimationFrame:fn=>{frames.set(++id,fn);return id;},cancelAnimationFrame:key=>frames.delete(key),setTimeout:(fn,delay)=>{timers.set(++id,{fn,at:now+delay});return id;},clearTimeout:key=>timers.delete(key),ResizeObserver:class{observe(){}disconnect(){}},devicePixelRatio:1,innerHeight:930};
 for(const [key,value]of Object.entries(values)){previous.push([key,Object.getOwnPropertyDescriptor(globalThis,key)]);Object.defineProperty(globalThis,key,{value,configurable:true,writable:true});}
 const cleanups=[];t.after(()=>{for(const fn of cleanups)fn();for(const [key,descriptor]of previous)descriptor?Object.defineProperty(globalThis,key,descriptor):delete globalThis[key];});
 return {values,cleanups,frames,async step(ms=16){now+=ms;const current=[...frames];frames.clear();for(const [,fn]of current)fn(now);for(const [key,timer]of [...timers])if(timer.at<=now){timers.delete(key);timer.fn();}await Promise.resolve();await Promise.resolve();},elapse(ms){now+=ms;}};
}
const canvas=()=>({clientWidth:1280,width:1280,height:720,style:{},addEventListener(){},removeEventListener(){},getContext:()=>({setTransform(){},clearRect(){},drawImage(){},save(){},restore(){},beginPath(){},rect(){},clip(){},moveTo(){},lineTo(){},stroke(){},translate(){},scale(){}})});
const mh10Grid=[['seven','bell','grape','watermelon','cherry'],['orange','plum','lemon','seven','bell'],['grape','watermelon','cherry','orange','plum']];

const areaOverlap=(a,b)=>Math.max(0,Math.min(a[0]+a[2],b[0]+b[2])-Math.max(a[0],b[0]))*Math.max(0,Math.min(a[1]+a[3],b[1]+b[3])-Math.max(a[1],b[1]));
test('MH10 retains the newer phone hitbox fix without changing wager areas or artwork size',()=>{
 for(const width of [320,360,390,430,600]){
  const geometry=portraitGeometry(width,818),areas=Presentation.prototype.hitAreas.call({geometry,model:{win:'0.00'}});
  for(const name of ['menu','sound','turbo']){
   assert.ok(areas[name][2]*geometry.scale>=43.99,name+' width at '+width);
   assert.ok(areas[name][3]*geometry.scale>=43.99,name+' height at '+width);
  }
  assert.equal(areaOverlap(areas.turbo,areas.spin),0,'TURBO does not overlap SPIN at '+width);
  assert.equal(areaOverlap(areas.turbo,areas.bet),0,'TURBO does not overlap BET at '+width);
  assert.deepEqual(areas.spin,geometry.controls.spin);assert.deepEqual(areas.bet,geometry.controls.bet);
 }
});

test('MH10 pending reveal and celebration freeze during a hidden interval, then finish exact targets',async t=>{
 const clock=browserClock(t),times=[];
 class TestPresentation extends Presentation{draw(time){times.push(time);}}
 const view=new TestPresentation(canvas(),{},()=>{});clock.cleanups.push(()=>view.destroy());
 view.set({wheel:5});let settled=0;view.onSettled=()=>settled++;
 view.animate(mh10Grid,[120,180,240,300,360]);await clock.step(32);
 const before={clock:view.presentationClock,offsets:[...view.reels.offsets],last:times.at(-1)};
 view.pause();clock.elapse(60000);assert.equal(clock.frames.size,0);
 view.set({balance:'100.00'});assert.equal(times.at(-1),before.last);assert.deepEqual(view.reels.offsets,before.offsets);assert.equal(view.presentationClock,before.clock);
 view.resume();await clock.step(16);assert.equal(view.presentationClock,before.clock+16);
 for(let frame=0;view.reels.phase!=='READY'&&frame<40;frame++)await clock.step(16);
 assert.equal(settled,1);assert.deepEqual(view.reels.grid,mh10Grid);assert.equal(view.model.wheel,5);
 const celebration=view.celebrate('50.00');await clock.step(64);view.pause();const pausedAt=view.presentationClock;
 clock.elapse(120000);assert.equal(view.celebration,'50.00');assert.equal(view.presentationClock,pausedAt);
 view.resume();for(let frame=0;view.celebration&&frame<100;frame++)await clock.step(16);
 assert.equal(await celebration,true);assert.equal(view.celebration,null);
});

test('MH10 lifecycle cancellation resolves old visual waiters without an extra spin',async t=>{
 const clock=browserClock(t);class TestPresentation extends Presentation{draw(){}}
 const view=new TestPresentation(canvas(),{},()=>{});clock.cleanups.push(()=>view.destroy());
 let settled;view.onSettled=value=>{settled=value;};view.animate(mh10Grid,[100,200,300,400,500]);
 view.cancelPresentation();assert.equal(settled,false);assert.equal(view.reels.phase,'READY');assert.equal(clock.frames.size,0);
 const celebration=view.celebrate('5.00');view.cancelPresentation();assert.equal(await celebration,false);assert.equal(clock.frames.size,0);
});

const safariSource=await readFile(new URL('../safari/game.mjs',import.meta.url),'utf8');
test('Safari retains newer phone TURBO separation and at least44 CSS-pixel inputs',()=>{
 const begin=safariSource.indexOf('layout(){'),end=safariSource.indexOf('sprite(',begin);
 const method=safariSource.slice(begin,end);
 for(const width of [360,390,430]){
  const targets=new Map(),parent={style:{},querySelector:selector=>{if(!targets.has(selector))targets.set(selector,{style:{}});return targets.get(selector);}};
  const renderer={canvas:{parentElement:parent},ctx:{setTransform(){}},animation:{setLayout(){}}};
  vm.runInNewContext('({'+method+'}).layout.call(renderer)',{renderer,innerWidth:width,innerHeight:844,devicePixelRatio:2});
  const height=width*renderer.height/renderer.width;
  const rect=name=>{const style=targets.get('[data-action='+name+']').style;return [parseFloat(style.left)*width/100,parseFloat(style.top)*height/100,parseFloat(style.width)*width/100,parseFloat(style.height)*height/100];};
  for(const name of ['info','sound','speed']){const r=rect(name);assert.ok(r[2]>=43.99&&r[3]>=43.99,name+' at '+width);}
  assert.equal(areaOverlap(rect('speed'),rect('spin')),0,'TURBO versus SPIN at '+width);
  assert.equal(areaOverlap(rect('speed'),rect('bet')),0,'TURBO versus BET at '+width);
 }
});
function safariRenderer(clock){
 const start=safariSource.indexOf('var me=class Y'),end=safariSource.indexOf(',b=t=>document.querySelector',start);
 assert.ok(start>=0&&end>start);
 const context=vm.createContext({...clock.values,H:['j','q','k','a','zebra','elephant','tiger','lion','smartsoft'],fe:expansionColumns,window:{addEventListener(){},removeEventListener(){}}});
 const Renderer=vm.runInContext('('+safariSource.slice(start+'var me='.length,end).replaceAll('import.meta.url',"'https://local.invalid/safari/game.mjs'")+')',context);
 class TestRenderer extends Renderer {
  layout(){this.width=960;this.height=540;this.portrait=false;this.controls=Object.fromEntries(['spin','auto','bet','speed','info','sound','gamble'].map(name=>[name,[0,0,0,0]]));}
  sprite(){}fitSprite(){}label(){}drawHeader(){}drawMultiplier(){}
 }
 const stops=[],animation={expansion:[],setExpansions(value){this.expansion=value;},drawBackground(){},drawExpansions(){},destroy(){}};
 const bank={atlas:{files:{'background.jpg':'background','portrait-background.jpg':'background'}},images:new Map([['background',{width:960,height:540}]])};
 const view=new TestRenderer(canvas(),bank,animation,col=>stops.push(col));clock.cleanups.push(()=>view.destroy());
 return {view,stops,animation};
}

test('Safari pauses receipt presentation and its multiplier clock, then finishes three reels once',async t=>{
 const clock=browserClock(t),{view,stops,animation}=safariRenderer(clock);
 const result={grid:Array.from({length:3},()=>['zebra','j','zebra']),wheelMultiplier:4,finalWin:'0.00',winLines:[]};
 view.start();const reveal=view.reveal(result);await clock.step(64);view.pause();
 const pausedAt=view.presentationClock;await clock.step(60000);
 assert.equal(view.presentationClock,pausedAt);assert.equal(view.busy,true);assert.equal(stops.length,0);assert.equal(animation.expansion.length,0);
 view.resume();view.stop();for(let frame=0;view.busy&&frame<30;frame++)await clock.step(16);
 await reveal;
 assert.equal(view.wheel,4);assert.deepEqual(Array.from(view.grid,row=>Array.from(row)),result.grid);assert.deepEqual(stops,[1,2,3]);
 assert.deepEqual(animation.expansion,[{col:0,symbol:'zebra'}]);
});

test('Safari handoff cancels an old reveal before it can apply a result',async t=>{
 const clock=browserClock(t),{view}=safariRenderer(clock),original=JSON.stringify(view.grid);
 view.start();const reveal=view.reveal({grid:Array.from({length:3},()=>['tiger','tiger','tiger']),wheelMultiplier:5,finalWin:'50.00',winLines:[]});
 view.abort();await clock.step(16);await assert.rejects(reveal,/STALE_PRESENTATION/);assert.equal(JSON.stringify(view.grid),original);assert.equal(view.busy,false);
});

test('Safari uses only consecutive full matching animal reels and does not modify the receipt grid',()=>{
 for(const symbol of ['zebra','elephant','tiger'])for(const [columns,expected]of [[[symbol,'j',symbol],[0]],[[symbol,symbol,'j'],[0,1]],[[symbol,symbol,symbol],[0,1,2]],[['j',symbol,symbol],[]]]){
  const grid=Array.from({length:3},()=>[...columns]),before=structuredClone(grid);
  assert.deepEqual(expansionColumns(grid).map(value=>value.col),expected);assert.deepEqual(grid,before);
 }
 assert.deepEqual(expansionColumns(Array.from({length:3},()=>['lion','lion','lion'])),[]);
 assert.deepEqual(expansionColumns([['zebra','zebra','zebra'],['j','zebra','zebra'],['zebra','zebra','zebra']]),[]);
});

test('Safari audio ignores a late play promise after visibility suspension',async()=>{
 const start=safariSource.indexOf('var C=class'),end=safariSource.indexOf(';function de(',start);assert.ok(start>=0&&end>start);
 const AudioEngine=vm.runInNewContext('('+safariSource.slice(start+'var C='.length,end)+')',{URL});
 let visible=true,release;const clips=[];
 class Clip{constructor(){this.pauses=0;clips.push(this);}play(){return new Promise(resolve=>{release=resolve;});}pause(){this.pauses++;}}
 const audio=new AudioEngine({base:new URL('https://local.invalid/'),map:{'Background.mp3':'background.mp3'},enabled:()=>true,effects:()=>true,music:()=>true,visible:()=>visible,Audio:Clip});
 audio.syncMusic();assert.equal(clips.length,1);visible=false;audio.stop();release();await Promise.resolve();await Promise.resolve();
 assert.equal(audio.live.size,0);assert.equal(audio.background,null);assert.ok(clips[0].pauses>=1);audio.syncMusic();assert.equal(clips.length,1);
});
