// Retained renderer/audio suite redirected to the isolated game and shared foundation.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {dirname,resolve} from 'node:path';
import {habeshaLayout,pendingReelPhase,settledReelPhase,reelPhaseAt,habeshaMultiplierGeometry,INITIAL_MULTIPLIER_VALUES,multiplierNeighbors,multiplierTrack} from '../games/habesha/habesha-layout.mjs';
import {HabeshaLifecycle} from '../games/habesha/habesha-lifecycle.mjs';
import {HABESHA_WIN_SPRITES,drawHabeshaWinSummary,habeshaWinAmount} from '../games/habesha/habesha-win-summary.mjs';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'../../..');
const base=resolve(root,'live-frontend/zplay-native-machines-20261119-habesha-r4');
const changed=resolve(root,'changes/dedicated-resume/games/habesha');
const inherited=resolve(root,'changes/dedicated-resume/shared');
let now=0;
const context=vm.createContext({URL,Map,Set,Math,Number,Promise,console,performance:{now:()=>now},matchMedia:()=>({matches:false}),requestAnimationFrame:()=>1,cancelAnimationFrame:()=>{}});
const modules=new Map();
const stubs={
 'registry.mjs':{gameConfig(){},gameConfigForReceipt(){},isLegacyModel(){},presentationGameId(){}},
 'native-animation-runtime.mjs':{createNativeAnimation(){return {destroy(){},draw(){}};}},
 'audio-banks.mjs':{getAudioSamples:()=>({})},
 'audio-samples.mjs':{audioSamples:{}},
 'audio-loop.mjs':{seamlessBuffer:(_context,buffer)=>buffer},
 'native-audio-gains.mjs':{nativeBackgroundGain:(_id,gain)=>gain,nativeEffectGain:(_id,_name,gain)=>gain}
};
async function moduleFor(name){
 if(modules.has(name))return modules.get(name);
 let module;
 if(stubs[name]){const exports=stubs[name];module=new vm.SyntheticModule(Object.keys(exports),function(){for(const [key,value]of Object.entries(exports))this.setExport(key,value);},{context,identifier:name});}
 else{let source;try{source=await readFile(resolve(changed,name),'utf8');}catch{try{source=await readFile(resolve(inherited,name),'utf8');}catch{source=await readFile(resolve(base,name),'utf8');}}module=new vm.SourceTextModule(source,{context,identifier:name,initializeImportMeta:meta=>{meta.url='https://fixture.invalid/'+name;}});}
 modules.set(name,module);await module.link(specifier=>moduleFor(specifier.split('/').at(-1)));return module;
}
const rendererModule=await moduleFor('habesha-renderer.mjs');await rendererModule.evaluate();
const audioModule=await moduleFor('habesha-audio.mjs');await audioModule.evaluate();
const {HabeshaRenderer}=rendererModule.namespace,{HabeshaAudio}=audioModule.namespace;
const {ReelMotion,Particles}=modules.get('motion.mjs').namespace;
const {gridFromStops}=modules.get('contract.mjs').namespace;

function makeRenderer(){
 const calls=[],game={id:'habesha_fortune_5_native',rows:3,reels:3,strips:[0,1,2].map(col=>Array.from({length:32},(_,i)=>'symbol_'+((i+col)%9)))};
 const renderer=Object.create(HabeshaRenderer.prototype);
 Object.assign(renderer,{game,machineId:game.id,stops:[0,0,0],grid:gridFromStops(game,[0,0,0]),wheel:5,wheelValues:[...INITIAL_MULTIPLIER_VALUES],wheelTrack:multiplierTrack(INITIAL_MULTIPLIER_VALUES,'initial'),chooseMultiplierIndex:null,landscapeSprites:new Map(),landscapeSymbolMeta:new Map(),pendingSpin:null,result:null,resolve:null,ready:false,running:true,last:now,presentationClock:0,presentedAt:0,stats:{frames:0},motion:new ReelMotion({duration:950,stagger:190,startStagger:0,travel:12,wheelEnd:950},3),particles:new Particles(),audio:{event:(...args)=>calls.push(['event',...args]),stop:(...args)=>calls.push(['stop',...args]),win:(...args)=>calls.push(['win',...args]),setSuspended:(...args)=>calls.push(['suspend',...args])}});
 return {renderer,calls,game};
}

test('landscape uses a wide board composition while portrait stays independent',()=>{
 const wide=habeshaLayout(1363,766),portrait=habeshaLayout(390,836);
 assert.equal(wide.landscape,true);assert.equal(wide.width,1366);assert.equal(wide.height,768);
 assert.equal(portrait.landscape,false);assert.equal(portrait.width,420);
 for(const layout of [wide,portrait])for(const key of ['grid','board','multiplier','logo']){
  const box=layout[key];assert.ok(box.x>=0&&box.y>=0&&box.x+box.width<=layout.width&&box.y+box.height<=layout.height,key+' must fit');
 }
});

test('portrait keeps uniform source scale at the two measured full-width phone canvases',()=>{
 for(const [width,height]of [[390,817.59375],[360,774]]){
  const layout=habeshaLayout(width,height);
  assert.ok(Math.abs(width/layout.width-height/layout.height)<1e-12,'the portrait must not stretch source pixels to fill a fixed aspect ratio');
  assert.equal(layout.landscape,false);
  const {reels}=layout,scale=width/layout.width;
  assert.ok(Math.abs(reels.width*scale-149*width/390)<1e-9);
  assert.ok(Math.abs(reels.columnStep*scale-82*width/390)<1e-9);
  assert.ok(Math.abs(reels.rowStep*scale-74.5*width/390)<1e-9);
 }
});

test('actual portrait draws preserve all nine atlas offsets and the independently fitted source canvases',async()=>{
 const manifest=JSON.parse(await readFile(resolve(base,'habesha-art.json'),'utf8'));
 const entries=new Map(Object.values(manifest.sprites).map(entry=>[entry.name,entry]));
 // Source-origin fits from the current official 390x844 portrait, not cropped
 // sprite boxes: cup, bottle, jug, hat, instrument, bus, woman, animal, monument.
 const observed=[[0,1,0,70,192,150],[1,1,2,235,193,148],[2,2,1,153,267,149],[3,2,0,71,267,149],
  [4,0,0,72,119,147],[5,0,2,235,118,149],[6,0,1,153,118,149],[7,2,2,235,267,149],[8,1,1,152,192,150]];
 const {renderer}=makeRenderer(),draws=[];renderer.layout=habeshaLayout(390,817.59375);renderer.spriteMeta=entries;
 renderer.atlas=new Map(Array.from({length:9},(_,i)=>['symbol_'+i,{symbol:i}]));
 const scale=390/renderer.layout.width,reels=renderer.layout.reels;
 for(const [symbol,row,col,originX,originY,fullSize]of observed){
  renderer.drawSymbol({drawImage:(...args)=>draws.push(args)},'symbol_'+symbol,reels.x+col*reels.columnStep,reels.y+row*reels.rowStep,reels.width,reels.height);
  const [image,sx,sy,sw,sh,dx,dy,dw,dh]=draws.at(-1),entry=entries.get('Box/'+symbol),trim=entry.spriteSourceSize;
  assert.equal(image.symbol,symbol);assert.deepEqual([sx,sy,sw,sh],[trim.x,trim.y,trim.w,trim.h]);
  const sourceScaleX=dw/sw,sourceScaleY=dh/sh;
  assert.ok(Math.abs(sourceScaleX-sourceScaleY)<1e-12,'trim shape cannot change the common source scale');
  assert.ok(Math.abs((dx-sx*sourceScaleX)*scale-originX)<=2,'source x '+symbol);
  assert.ok(Math.abs((dy-sy*sourceScaleY)*scale+26-originY)<=2,'source y '+symbol);
  assert.ok(Math.abs(entry.sourceSize.w*sourceScaleX*scale-fullSize)<=2,'source width '+symbol);
 }
});

function loadingFixture(){
 const entries=new Map(),decodes=new Map(),styles=new Map();
 const entry=name=>({name,path:name.replaceAll('/','-')+'.png',sourceSize:{w:200,h:200},spriteSourceSize:{x:0,y:0,w:200,h:200}});
 const names=['Vertical/Box/Background','Multiplier/Background','Multiplier/BackgroundBorder',
  ...Array.from({length:9},(_,i)=>'Box/'+i),...Array.from({length:9},(_,i)=>'Box/Blur/'+i),
  ...Array.from({length:5},(_,i)=>'Multiplier/'+(i+1)),...Array.from({length:5},(_,i)=>'Multiplier/Active-'+(i+1)),
  'Buttons/Spin','Buttons/AutoPlay','Buttons/Bet'];
 const sprites=Object.fromEntries(names.map(name=>[name,entry(name)])),rawAssets=[];
 for(const folder of ['Start/Logo',...Array.from({length:9},(_,i)=>'Spine/Box/'+i)]){
  const stem=folder==='Start/Logo'?'logo':'symbol';
  for(const file of [stem+'.json',stem+'.atlas.txt','page.png'])rawAssets.push({sourceUrl:'https://official.invalid/'+folder+'/'+file,path:folder.replaceAll('/','-')+'-'+file});
 }
 rawAssets.push({sourceUrl:'https://official.invalid/Vertical/background.jpg',path:'background.jpg'});
 const landscape={background:{path:'wide-background.jpg'},sprites:Object.fromEntries([
  ...Array.from({length:9},(_,i)=>'Box/'+i),...Array.from({length:9},(_,i)=>'Box/Blur/'+i),'Box/Background','Buttons/Spin','Buttons/AutoPlay','Buttons/Bet','Start/Footer'
 ].map(name=>[name,{...entry(name),path:'wide-'+entry(name).path}]))};
 const manifest={sprites,rawAssets};
 class LoadedImage{
  set src(url){this.url=String(url);entries.set(this.url,this);queueMicrotask(()=>this.onload());}
  decode(){if(this.url.includes('/win-')||!/Buttons-|Start-Footer/.test(this.url))return Promise.resolve();return new Promise((resolve,reject)=>decodes.set(this.url,{resolve,reject}));}
 }
 const renderer=Object.create(HabeshaRenderer.prototype);
 Object.assign(renderer,{canvas:{ownerDocument:{body:{style:{setProperty:(key,value)=>styles.set(key,value)}}}},atlas:new Map(),sprites:new Map(),spriteBounds:new Map(),spriteMeta:new Map(),symbolAnimations:new Map(),landscapeSprites:new Map(),landscapeSymbolMeta:new Map(),controlImages:new Map(),winSprites:new Map()});
 const winArt={sprites:Object.fromEntries(HABESHA_WIN_SPRITES.map(name=>[name,{...entry(name),path:'win-'+entry(name).path}]))};
 return {renderer,entries,decodes,styles,Image:LoadedImage,fetch:async url=>({ok:true,json:async()=>String(url).endsWith('/habesha-art.json')?manifest:String(url).endsWith('/habesha-landscape-art.json')?landscape:String(url).endsWith('/habesha-win-art.json')?winArt:{},text:async()=>'page.png\n'})};
}

test('win summary uses the validated line, native symbol and credited total without altering the receipt',()=>{
 const line=Object.freeze({line:3,symbol:'symbol_7',count:3,baseWin:'0.1250',win:'0.5000'});
 const result=Object.freeze({finalWin:'0.49',wheelMultiplier:4,winLines:Object.freeze([line])});
 const sprites=new Map(HABESHA_WIN_SPRITES.map(name=>[name,{name}])),draws=[],texts=[];
 const c={save(){},restore(){},drawImage:(...x)=>draws.push(x),fillText:(...x)=>texts.push(x),measureText:s=>({width:s.length*5})};
 drawHabeshaWinSummary(c,{layout:habeshaLayout(360,774),result,activeLine:line,sprites,currency:'ETB',elapsed:0});
 assert.deepEqual(texts.map(t=>t[0]),['WIN','0.49',' ETB','LINE 3','0.125 X 4 = 0.50 ETB']);
 assert.equal(draws[0][0].name,'Vertical/Box/Line/3');
 assert.deepEqual(draws.slice(2).map(x=>x[0].name),Array(3).fill('Vertical/Lines/7'));
 const banner=draws[1],scale=360/420;
 assert.ok(Math.abs(banner[1]*scale-135)<.01);assert.ok(Math.abs(banner[2]*scale+26-360.29)<.01);
 assert.ok(Math.abs(banner[3]*scale-143.55)<.01,'current official 360px banner fit');
 assert.equal(result.finalWin,'0.49','do not replace credited total with the sum of line values');
});

test('win labels preserve four-decimal line precision and hide the native line after its flash',()=>{
 assert.equal(habeshaWinAmount('1.2300'),'1.23');assert.equal(habeshaWinAmount('1.2345'),'1.2345');
 assert.throws(()=>habeshaWinAmount('1e2'),/HABESHA_WIN_AMOUNT/);
 const draws=[],texts=[],c={save(){},restore(){},drawImage:(...x)=>draws.push(x),fillText:(...x)=>texts.push(x),measureText:s=>({width:s.length*5})};
 const result={finalWin:'0.10',wheelMultiplier:1},line={line:1,symbol:'symbol_0',baseWin:'0.1000',win:'0.1000'};
 drawHabeshaWinSummary(c,{layout:habeshaLayout(1280,720),result,activeLine:line,sprites:new Map(HABESHA_WIN_SPRITES.map(name=>[name,{name}])),elapsed:500});
 assert.equal(draws.length,4);assert.equal(draws[0][0].name,'Start/FooterWin');
 assert.deepEqual(draws.slice(1).map(x=>x[0].name),Array(3).fill('Lines/0'));
 drawHabeshaWinSummary(c,{layout:habeshaLayout(390,818),result:{finalWin:'0.00'},activeLine:line});
 assert.equal(draws.length,4,'a losing round cannot retain the previous winning overlay');
});

test('renderer ready waits for the actual CSS control images to decode',async t=>{
 const fixture=loadingFixture(),before={Image:context.Image,fetch:context.fetch};Object.assign(context,{Image:fixture.Image,fetch:fixture.fetch});
 t.after(()=>Object.assign(context,before));
 const ready=fixture.renderer.load();let resolved=false;ready.then(()=>{resolved=true;});
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(fixture.decodes.size,7,'both orientations and the desktop footer have explicit image ownership');
 assert.equal(resolved,false);assert.equal(fixture.renderer.ready,undefined);assert.equal(fixture.styles.size,0);
 const last=[...fixture.decodes.keys()].at(-1);
 for(const [url,decode]of fixture.decodes)if(url!==last)decode.resolve();
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(resolved,false,'one undecoded CSS background must keep artReady pending');
 fixture.decodes.get(last).resolve();await ready;
 assert.equal(fixture.renderer.ready,true);assert.equal(fixture.renderer.controlImages.size,7);assert.equal(fixture.styles.size,7);
 assert.equal(fixture.renderer.atlas.officialSymbolCount,9);assert.equal(fixture.renderer.symbolAnimations.size,9);
});

test('a required CSS control decode failure cannot produce a ready cabinet',async t=>{
 const fixture=loadingFixture(),before={Image:context.Image,fetch:context.fetch};Object.assign(context,{Image:fixture.Image,fetch:fixture.fetch});
 t.after(()=>Object.assign(context,before));
 const rejected=assert.rejects(fixture.renderer.load(),/HABESHA_IMAGE_DECODE_UNAVAILABLE/);
 await new Promise(resolve=>setImmediate(resolve));
 const [first,...rest]=fixture.decodes.values();first.reject(Error('decode failed'));for(const decode of rest)decode.resolve();
 await rejected;assert.equal(fixture.renderer.ready,undefined);assert.equal(fixture.renderer.officialArt,undefined);
});

test('every pending phase lands on the server stop without a discontinuous grid swap',()=>{
 for(const length of [32,58,64])for(const oldStop of [0,length-1])for(const stop of [0,1,length-1])for(const delay of [0,95,1507,22000]){
  const start=pendingReelPhase(oldStop,delay),end=settledReelPhase(start,stop,length);
  assert.ok(end>=start+12);assert.equal(((end%length)+length)%length,((stop-1+length)%length));
  assert.equal(reelPhaseAt(start,end,0,950),start);assert.equal(reelPhaseAt(start,end,1,950),end);
  let previous=start;for(let step=1;step<=100;step++){const phase=reelPhaseAt(start,end,step/100,950);assert.ok(phase>=previous-1e-10);assert.ok(phase<=end+1e-10);previous=phase;}
 }
});

test('the decorative initial cabinet is 3 / 5 / 1 and a receipt always replaces its center',()=>{
 const original={load:HabeshaRenderer.prototype.load,resize:HabeshaRenderer.prototype.resize,resume:HabeshaRenderer.prototype.resume};
 Object.assign(HabeshaRenderer.prototype,{load(){return Promise.resolve();},resize(){},resume(){}});
 try{
  const {game}=makeRenderer(),renderer=new HabeshaRenderer({getContext:()=>({})},game,{});
  assert.equal(renderer.wheel,5);assert.deepEqual(Array.from(renderer.wheelValues),[3,5,1]);
  const result={roundId:'restored-receipt',grid:gridFromStops(game,[1,2,3]),stops:[1,2,3],wheelMultiplier:2};
  renderer.restore(result);assert.equal(renderer.wheel,2);assert.equal(renderer.wheelValues[1],2);assert.equal(renderer.result,result);
 }finally{Object.assign(HabeshaRenderer.prototype,original);}
});

test('cosmetic neighbors never replace the selected multiplier and replay choices stay stable',()=>{
 for(let selected=1;selected<=5;selected++){
  const result=multiplierNeighbors(selected,'round-id',length=>length-1);
  assert.equal(result[1],selected);assert.equal(new Set(result).size,3);
  assert.ok(result.every(value=>value>=1&&value<=5));
  assert.deepEqual(multiplierNeighbors(selected,'round-id'),multiplierNeighbors(selected,'round-id'));
 }
 assert.throws(()=>multiplierNeighbors(0),/INVALID_PRESENTATION_MULTIPLIER/);
 assert.throws(()=>multiplierNeighbors(5,'id',()=>5),/INVALID_COSMETIC_INDEX/);
 assert.notDeepEqual(multiplierNeighbors(5,'id',()=>0),multiplierNeighbors(5,'id',length=>length-1));
});

test('actual multiplier layers retain all receipt centers and cosmetic neighbors across delay, landing and idle',()=>{
 for(const dimensions of [[420,900],[1366,768]])for(let previous=1;previous<=5;previous++)for(let target=1;target<=5;target++)for(const delay of [0,95,1507,22000]){
  now=0;const {renderer,game}=makeRenderer(),draws=[];
  renderer.restore({roundId:'previous-'+previous,stops:[0,0,0],grid:gridFromStops(game,[0,0,0]),wheelMultiplier:previous});
  Object.assign(renderer,{layout:habeshaLayout(...dimensions),canvas:{width:dimensions[0],height:dimensions[1]},background:{width:420,height:900},landscapeBackground:{width:2470,height:1220},landscapeBoard:{},logo:{draw(){}},symbolAnimations:new Map(),spriteBounds:new Map(),atlas:new Map(Array.from({length:9},(_,i)=>['symbol_'+i,{}])),sprites:new Map(),reducedMotion:true});
  for(const name of ['Vertical/Box/Background','Multiplier/Background','Multiplier/BackgroundBorder',...Array.from({length:5},(_,i)=>'Multiplier/'+(i+1)),...Array.from({length:5},(_,i)=>'Multiplier/Active-'+(i+1))])renderer.sprites.set(name,{name});
  renderer.ctx={setTransform(){},save(){},restore(){},beginPath(){},rect(){},clip(){},drawImage(image,x,y,width,height){if(/^Multiplier\/(?:Active-)?[1-5]$/.test(image?.name))draws.push({name:image.name,x,y,width,height});}};
  const snapshot=()=>{draws.length=0;renderer.draw(0);return structuredClone(draws);};
  const geometry=habeshaMultiplierGeometry(renderer.layout),normal=geometry.normal,active=geometry.active;
  const visible=items=>[0,1,2].map(row=>{
   const isActive=row===1,expectedY=normal.y+row*normal.step+(isActive?active.dy:0);
   const candidates=items.filter(item=>item.name.startsWith('Multiplier/Active-')===isActive).sort((a,b)=>Math.abs(a.y-expectedY)-Math.abs(b.y-expectedY));
   assert.ok(candidates[0]);return candidates[0];
  });
  assert.equal(Number(visible(snapshot())[1].name.at(-1)),previous);
  renderer.beginPendingSpin();assert.equal(Number(visible(snapshot())[1].name.at(-1)),previous,'starting a spin must not advance the value');
  renderer.pendingSpin.elapsed=delay;const beforeReceipt=snapshot();
  const result={roundId:'new-'+target,stops:[1,2,3],wheelMultiplier:target,grid:gridFromStops(game,[1,2,3]),winLines:[],finalWin:'0.00',bet:'2.00'};
  void renderer.start(result);assert.deepEqual(snapshot(),beforeReceipt,'receipt handoff must preserve the exact drawn multiplier phase and pictures');
  renderer.motion.elapsed=renderer.motion.profile.wheelEnd-.001;assert.equal(Number(visible(snapshot())[1].name.at(-1)),target,'last moving frame must approach the receipt center');
  renderer.motion.elapsed=renderer.motion.profile.wheelEnd;const landed=visible(snapshot());
  assert.equal(landed[1].name,'Multiplier/Active-'+target);
  assert.deepEqual(landed.map(item=>Number(item.name.at(-1))),Array.from(renderer.nextWheelValues));
  assert.equal(new Set(landed.map(item=>item.name.at(-1))).size,3);
  renderer.motion.elapsed=1330;now=16;renderer.loop(now);const settled=visible(snapshot());
  assert.deepEqual(settled,landed,'ending the whole spin must preserve all three visible pictures and their positions');
  assert.equal(renderer.wheel,target);assert.equal(renderer.result,result);assert.equal(result.wheelMultiplier,target);
 }
});

test('a delayed receipt transfers the pending animation once, then orders stop cues and win',async()=>{
 now=0;const {renderer,calls,game}=makeRenderer();renderer.presentedAt=200;
 const token=renderer.beginPendingSpin();assert.equal(renderer.presentedAt,0);
 for(let i=0;i<95;i++){now+=16;renderer.loop(now);}
 const phaseBefore=pendingReelPhase(0,token.elapsed),result={stops:[3,19,31],wheelMultiplier:4,finalWin:'10.00',bet:'2.00'};result.grid=gridFromStops(game,result.stops);
 const done=renderer.start(result);assert.equal(renderer.reelStarts[0],phaseBefore);assert.equal(renderer.pendingSpin,null);
 assert.equal(calls.filter(v=>v[0]==='event'&&v[1]==='start').length,1);
 assert.equal(calls.filter(v=>v[0]==='stop').length,0,'receipt must not cancel the start clip');
 renderer.cancelPendingSpin(token);assert.equal(calls.filter(v=>v[0]==='stop').length,0,'finally with consumed token must not stop active spin');
 for(let i=0;i<90;i++){now+=16;renderer.loop(now);}
 assert.equal(await done,result);assert.deepEqual(Array.from(renderer.stops),result.stops);assert.equal(renderer.wheel,4);
 assert.deepEqual(calls.filter(v=>v[0]==='event'&&v[1]==='reel-stop').map(v=>v[2]),[0,1,2]);
 const winIndex=calls.findIndex(v=>v[0]==='win'),lastStop=calls.findLastIndex(v=>v[0]==='event'&&v[1]==='reel-stop');assert.ok(winIndex>lastStop);
 assert.deepEqual(calls[winIndex],['win',10,2,4]);
});

test('cancelled pending request stops its own sound, and an old token cannot cancel the next spin',()=>{
 now=0;const {renderer,calls}=makeRenderer(),first=renderer.beginPendingSpin();renderer.cancelPendingSpin(first);
 assert.equal(renderer.pendingSpin,null);assert.deepEqual(calls.at(-1),['stop','reels']);
 const second=renderer.beginPendingSpin();renderer.cancelPendingSpin(first);assert.equal(renderer.pendingSpin,second);
});

test('visibility pause freezes presentation clock and resumes without a long elapsed jump',()=>{
 now=0;const {renderer,calls}=makeRenderer();renderer.beginPendingSpin();now=40;renderer.loop(now);
 const elapsed=renderer.pendingSpin.elapsed,presentation=renderer.presentationClock;renderer.pause();now+=30000;renderer.loop(now);
 assert.equal(renderer.pendingSpin.elapsed,elapsed);assert.equal(renderer.presentationClock,presentation);
 renderer.resume();now+=16;renderer.loop(now);assert.equal(renderer.pendingSpin.elapsed,elapsed+16);assert.equal(renderer.presentationClock,presentation+16);
 assert.deepEqual(calls.filter(v=>v[0]==='suspend'),[['suspend',true],['suspend',false]]);
});

function makeAudio(){
 const starts=[],audio=new HabeshaAudio();
 const gain=()=>({value:1,setValueAtTime(){},linearRampToValueAtTime(){},setTargetAtTime(){},cancelScheduledValues(){},cancelAndHoldAtTime(){}});
 audio.context={state:'running',currentTime:0,createBufferSource(){return{loop:false,connect(target){return target;},disconnect(){},start(time,offset){starts.push({name:[...audio.samples].find(([,buffer])=>buffer===this.buffer)?.[0],time,offset});},stop(){}};},createGain(){return{gain:gain(),connect(target){return target;},disconnect(){}};}};
 audio.master=audio.context.createGain();audio.unlock=async()=>{};audio.nativeBank={indexedStops:true,oneShotReels:true};
 audio.samples.set('spin',{duration:2});audio.samples.set('win',{duration:3});audio.samples.set('win-multiplier',{duration:4});
 return {audio,starts};
}

test('start sound belongs to reels and can be stopped on a definite request rejection',()=>{
 const {audio,starts}=makeAudio();audio.event('start');assert.equal(starts.length,1);assert.equal([...audio.nodes][0].group,'reels');
 audio.stop('reels');assert.equal(audio.nodes.size,0);assert.equal(audio.reelWanted,false);
});

test('paused win sound resumes at its frozen sample offset and a new spin clears it',()=>{
 const {audio,starts}=makeAudio();audio.win(10,2,4);assert.equal(starts.at(-1).name,'win-multiplier');
 audio.context.currentTime=.75;audio.setSuspended(true);assert.equal(audio.nodes.size,0);assert.equal(audio.pausedSamples[0].offset,.75);
 audio.context.currentTime=30.75;audio.setSuspended(false);assert.equal(starts.at(-1).offset,.75);assert.equal(audio.remainingWinMs(),3250);
 assert.equal([...audio.nodes].length,1);assert.equal([...audio.nodes][0].group,'win');assert.equal([...audio.nodes][0].offset,.75);
 audio.event('start');assert.equal([...audio.nodes].filter(n=>n.group==='win').length,0);assert.equal(audio.pausedSamples.length,0);
});

for(const cancel of [false,true])test('paused win '+(cancel?'stays cancelled':'resumes once')+' after delayed browser audio-context resume',async t=>{
 const {audio,starts}=makeAudio();delete audio.unlock;
 const original=context.AudioContext;context.AudioContext=function AudioContext(){};
 t.after(()=>{if(original)context.AudioContext=original;else delete context.AudioContext;});
 let resolveResume;audio.context.resume=()=>new Promise(resolve=>{resolveResume=resolve;});
 audio.win(10,2,4);audio.context.currentTime=.75;audio.setSuspended(true);
 audio.context.state='interrupted';audio.setSuspended(false);
 assert.equal(starts.length,1,'focus return cannot queue a sound on an interrupted clock');
 assert.equal(audio.pausedSamples.length,1,'frozen playback survives the asynchronous resume');
 if(cancel)audio.stop('win');
 audio.context.state='running';resolveResume();await Promise.resolve();await Promise.resolve();
 assert.equal(starts.length,cancel?1:2);assert.equal(audio.pausedSamples.length,0);
 if(!cancel){assert.equal(starts.at(-1).name,'win-multiplier');assert.equal(starts.at(-1).offset,.75);}
});

test('superclass suspension preserves the reel group and a win-only stop leaves that paused clip intact',()=>{
 const {audio,starts}=makeAudio();audio.event('start');audio.context.currentTime=.4;audio.setSuspended(true);
 assert.equal(audio.nodes.size,0);assert.equal(audio.pausedSamples.length,1);assert.equal(audio.pausedSamples[0].group,'reels');
 audio.stop('win');assert.equal(audio.pausedSamples.length,1,'stopping another group must not discard reels');
 audio.context.currentTime=40;audio.setSuspended(false);assert.equal(starts.length,2);assert.equal(starts.at(-1).name,'spin');assert.equal(starts.at(-1).offset,.4);
 assert.equal(audio.nodes.size,1);assert.equal([...audio.nodes][0].group,'reels');assert.equal([...audio.nodes][0].offset,.4);
 audio.stop('reels');assert.equal(audio.nodes.size,0);assert.equal(audio.reelWanted,false);
});

test('cancelling a hidden spin prevents its stale clip from restarting on return',()=>{
 const {audio,starts}=makeAudio();audio.event('start');audio.context.currentTime=.25;audio.setSuspended(true);audio.stop('reels');
 audio.context.currentTime=20;audio.setSuspended(false);assert.equal(starts.length,1);assert.equal(audio.pausedSamples.length,0);assert.equal(audio.nodes.size,0);
});

test('blur owner silences the actual audio class until both focus and visibility return',()=>{
 now=0;const {renderer}=makeRenderer(),{audio,starts}=makeAudio();renderer.audio=audio;
 const lifecycle=new HabeshaLifecycle(renderer);audio.event('start');audio.context.currentTime=.4;lifecycle.blur();
 assert.equal(renderer.running,false);assert.equal(audio.playbackSuspended,true);assert.equal(audio.nodes.size,0);
 lifecycle.visibility(true);audio.context.currentTime=20.4;lifecycle.focus(true);assert.equal(audio.nodes.size,0);assert.equal(starts.length,1);
 lifecycle.visibility(false);assert.equal(renderer.running,true);assert.equal(audio.nodes.size,1);assert.equal(starts.length,2);assert.equal(starts.at(-1).offset,.4);
 assert.equal([...audio.nodes][0].group,'reels');
});

test('focus while muted stays silent and unmute restores only the current spin portion',()=>{
 now=0;const {renderer}=makeRenderer(),{audio,starts}=makeAudio();renderer.audio=audio;
 const lifecycle=new HabeshaLifecycle(renderer);audio.event('start');audio.context.currentTime=.4;lifecycle.blur();audio.toggle();
 audio.context.currentTime=20.4;lifecycle.focus(false);assert.equal(audio.muted,true);assert.equal(audio.nodes.size,0);assert.equal(starts.length,1);
 audio.context.currentTime=20.9;audio.toggle();assert.equal(audio.nodes.size,1);assert.equal(starts.length,2);assert.ok(Math.abs(starts.at(-1).offset-.9)<1e-10);
 assert.equal([...audio.nodes][0].group,'reels');
});

test('unmute cannot replay an ended or cancelled spin clip',()=>{
 for(const cancelled of [false,true]){
  const {audio,starts}=makeAudio();audio.event('start');audio.context.currentTime=.4;audio.toggle();
  if(cancelled)audio.stop('reels');audio.context.currentTime=5;audio.toggle();
  assert.equal(audio.nodes.size,0);assert.equal(starts.length,1);
 }
});
