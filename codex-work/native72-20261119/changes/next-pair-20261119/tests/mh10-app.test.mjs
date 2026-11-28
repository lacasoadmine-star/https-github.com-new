import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
import {Session,ApiError,money,GAME_ID} from '../mh10/session.mjs';
const source=await readFile(new URL('../mh10/app.mjs',import.meta.url),'utf8');
const identity={mathVersion:'fixture-v1',engineVersion:'fixture-engine-v1',mathSha256:'b'.repeat(64)};
const guardA='a'.repeat(64),guardB='c'.repeat(64),token=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const decimal=value=>`${value/100n}.${String(value%100n).padStart(2,'0')}`;
const turn=()=>new Promise(resolve=>setImmediate(resolve));
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};};
function account(){return {authenticated:true,currency:'ETB',sessionGuard:guardA,balance:'100.00',game:{id:GAME_ID,reels:5,rows:3,betLevels:['0.10','1.00','2.00'],...identity,symbols:['seven','bell','grape','watermelon','lemon','plum','orange','cherry'],wheel:{values:[1,2,3,4,5]},features:{gambleRounds:5,freeSpins:{spins:0}},enabled:true,freshReleaseReady:true,paytable:{seven:{3:2}}}};}
function receipt(request,{win='5.00',before='100.00'}={}){const after=decimal(money(before)-money(request.bet)+money(win));return {gameId:GAME_ID,roundId:token(100),bet:request.bet,currency:'ETB',isFree:false,...identity,grid:Array.from({length:3},()=>Array(5).fill('seven')),wheelMultiplier:3,winLines:[],finalWin:win,balanceAfter:after,walletReceipt:{currency:'ETB',balanceBefore:before,chargedStake:request.bet,finalWin:win,balanceAfter:after}};}
class Emitter{constructor(){this.events=new Map();}addEventListener(type,listener){if(!this.events.has(type))this.events.set(type,[]);this.events.get(type).push(listener);}fire(type,event={}){for(const listener of this.events.get(type)||[])listener(event);}}
class Element extends Emitter{
 constructor(tag='div'){super();this.tagName=tag.toUpperCase();this.children=[];this.dataset={};this.hidden=false;this.open=false;this.value='';this._text='';const classes=new Set();this.classList={toggle(name,force){const enabled=force===undefined?!classes.has(name):Boolean(force);if(enabled)classes.add(name);else classes.delete(name);return enabled;},contains:name=>classes.has(name)};}
 set textContent(value){this._text=String(value);this.children=[];}get textContent(){return this._text;}
 append(...nodes){this.children.push(...nodes.filter(node=>typeof node==='object'));}replaceChildren(...nodes){this.children=[];this.append(...nodes);}
 showModal(){this.open=true;}close(){this.open=false;this.fire('close');}
 insertRow(){const row=new Element('tr');this.append(row);return row;}insertCell(){const cell=new Element('td');this.append(cell);return cell;}
}
async function fixture({saved=null}={}){
 let state=account(),handler=null,session,view,uuid=0;const calls=[],audio=[];
 const storageData=new Map(),storage={getItem:key=>storageData.get(key)??null,setItem:(key,value)=>storageData.set(key,value),removeItem:key=>storageData.delete(key)};
 if(saved)storage.setItem('zplay.fresh.20261114.'+GAME_ID,JSON.stringify(saved));
 const document=new Emitter(),window=new Emitter(),elements=new Map(['status','recover','signin','menu','menu-body','tabs','menu-title','close','game'].map(id=>[id,new Element()]));
 document.hidden=false;document.focused=true;document.hasFocus=()=>document.focused;document.querySelector=selector=>elements.get(selector.slice(1));document.createElement=tag=>new Element(tag);document.documentElement={requestFullscreen:async()=>{}};document.exitFullscreen=async()=>{};
 for(const name of ['rules','settings','history']){const tab=new Element('button');tab.dataset.tab=name;elements.get('tabs').append(tab);}
 const request=async(path,payload)=>{
  calls.push({path,payload});if(path==='/api/slots/fresh-state?gameId='+GAME_ID)return structuredClone(state);
  if(path==='/api/slots/rounds')return {items:[]};
  if(handler)return handler(path,payload);
  const result=receipt(payload,{before:state.balance});state.balance=result.balanceAfter;return result;
 };
 class ClientSession extends Session{constructor(options){super({...options,request,uuid:()=>token(++uuid)});session=this;}}
 class View{
  constructor(){view=this;this.model={bet:'—',balance:'—'};this.reels={phase:'READY'};this.updates=[];this.animations=[];this.paused=false;this.cancelled=0;}
  set(value){Object.assign(this.model,value);this.updates.push(structuredClone(value));}pause(){this.paused=true;}resume(){this.paused=false;}
  animate(grid){this.animations.push(grid);this.reels.phase='SPINNING';}stop(){this.stopped=true;}
  settle(){this.reels.phase='READY';const done=this.onSettled;this.onSettled=null;done?.(true);}
  celebrate(){this.celebration=deferred();return this.celebration.promise;}
  cancelPresentation(){this.cancelled++;this.reels.phase='READY';const done=this.onSettled;this.onSettled=null;done?.(false);this.celebration?.resolve(false);}
 }
 const sounds={set:(...values)=>audio.push(['set',...values]),play:name=>audio.push(['play',name]),stop:name=>audio.push(['stop',name]),setSuspended:value=>audio.push(['suspended',value]),unlock:()=>audio.push(['unlock'])};
 const context=vm.createContext({document,window,localStorage:storage,setTimeout,clearTimeout,console});
 const modules=new Map();
 function dependency(name,exports){const module=new vm.SyntheticModule(Object.keys(exports),function(){for(const [key,value]of Object.entries(exports))this.setExport(key,value);},{context,identifier:name});modules.set(name,module);}
 dependency('./atlas.mjs',{loadAtlas:async()=>({})});dependency('./presentation.mjs',{Presentation:View});dependency('./session.mjs',{Session:ClientSession,transport:()=>request,money});dependency('./audio.mjs',{createAudio:async()=>sounds});
 const module=new vm.SourceTextModule(source+'\nexport const qa={spin,connect,reveal,settledGamble,action,autoMenu,gambleMenu,read:()=>({busy,autoRemaining,needsReconnect,uiEpoch}),setAuto:value=>autoRemaining=value};',{context,identifier:'mh10-app.mjs'});
 await module.link(name=>{assert.ok(modules.has(name),'Known local dependency '+name);return modules.get(name);});await module.evaluate();
 return {app:module.namespace.qa,document,window,elements,storage,storageData,calls,audio,get session(){return session;},get view(){return view;},get state(){return state;},setState:value=>state=value,setHandler:value=>handler=value};
}

test('MH10 accepted reveal survives finish generation refresh and returns usable controls',async()=>{
 const f=await fixture();assert.equal(f.view.model.bet,'1.00');assert.equal(f.view.model.enabled,true);
 const done=f.app.spin();await turn();assert.equal(f.view.animations.length,1);assert.equal(f.app.read().busy,true);
 f.view.settle();await done;assert.equal(f.session.phase,'READY');assert.equal(f.view.model.balance,'104.00');assert.equal(f.view.model.enabled,true);assert.equal(f.app.read().busy,false);
 assert.ok(f.audio.some(event=>event[0]==='stop'&&event[1]==='Spin.mp3'));
});

test('MH10 preserves the existing Player sign-in route and return game',async()=>{
 const f=await fixture();assert.equal(f.elements.get('signin').href,'/?login=1&return=%2Fzplay74%2Fmulti-hot-10%2F');
 assert.equal(f.elements.get('signin').textContent,'Sign in to ZPLAY');
});

test('MH10 AUTO selection sends no wager until its current START PLAY button is pressed',async()=>{
 const f=await fixture();f.app.autoMenu();
 const body=f.elements.get('menu-body'),counts=body.children.find(child=>child.className==='auto-counts');
 assert.deepEqual(counts.children.filter(child=>child.classList.contains('active')).map(child=>child.textContent),['100']);
 counts.children[1].onclick();
 assert.equal(f.elements.get('menu').open,true);assert.equal(f.app.read().autoRemaining,0);
 assert.equal(f.calls.filter(call=>call.payload).length,0);
 const start=body.children.find(child=>child.textContent==='START PLAY');start.onclick();await turn();
 assert.equal(f.calls.filter(call=>call.payload).length,1);assert.equal(f.app.read().autoRemaining,50);
 f.app.setAuto(0);f.view.settle();await turn();
 assert.equal(f.view.model.enabled,true);
});

test('MH10 stale or blurred AUTO START callbacks neither post nor arm autoplay',async()=>{
 for(const invalidate of ['blur','closed','different-menu','account']){
  const f=await fixture();f.app.autoMenu();
  const start=f.elements.get('menu-body').children.find(child=>child.textContent==='START PLAY');
  if(invalidate==='blur')f.window.fire('blur');
  if(invalidate==='closed')f.elements.get('menu').close();
  if(invalidate==='different-menu')await f.app.action('bet');
  if(invalidate==='account'){
   const next=account();next.sessionGuard=guardB;f.setState(next);await f.app.connect();
  }
  start.onclick();await turn();assert.equal(f.calls.filter(call=>call.payload).length,0,invalidate);
  assert.equal(f.app.read().autoRemaining,0,invalidate);
 }
});

test('MH10 definite refusal clears busy and restores READY controls without a pending token',async()=>{
 const f=await fixture();f.setHandler(async()=>{throw new ApiError('HOUSE_RESERVE_INSUFFICIENT',503);});await f.app.spin();
 assert.equal(f.session.pending,null);assert.equal(f.storageData.size,0);assert.equal(f.view.model.balance,'100.00');assert.equal(f.view.model.enabled,true);assert.equal(f.app.read().busy,false);assert.equal(f.elements.get('recover').hidden,true);assert.match(f.elements.get('status').textContent,/not accepted/);
});

test('MH10 uncertain response exposes RECOVER and reuses its exact token',async()=>{
 const f=await fixture();let count=0;f.setHandler(async(_,request)=>{if(!count++)throw new ApiError('UNCONFIRMED',503);const result=receipt(request);f.state.balance='104.00';return result;});
 await f.app.spin();const tokenBefore=f.session.pending.roundToken;assert.equal(f.view.model.enabled,false);assert.equal(f.elements.get('recover').hidden,false);
 const done=f.elements.get('recover').onclick();await turn();assert.equal(f.view.animations.length,1);f.view.settle();await done;
 const posts=f.calls.filter(call=>call.payload);assert.equal(posts[1].payload.roundToken,tokenBefore);assert.equal(posts[1].payload.replayOnly,true);assert.equal(f.view.model.enabled,true);assert.equal(f.elements.get('recover').hidden,true);
});

test('MH10 ignores an old receipt after storage switches to another account and pending token',async()=>{
 const response=deferred(),f=await fixture();f.setHandler(()=>response.promise);const oldDone=f.app.spin();await turn();const previous=structuredClone(f.session.pending),newer={...previous,sessionGuard:guardB,roundToken:token(900)};
 const state=account();state.sessionGuard=guardB;state.balance='777.00';f.setState(state);f.storage.setItem(f.session.key,JSON.stringify(newer));f.window.fire('storage',{key:f.session.key,storageArea:f.storage});await turn();
 assert.equal(f.view.model.balance,'777.00');assert.equal(f.elements.get('recover').hidden,false);
 response.resolve(receipt(previous));await oldDone;assert.equal(f.view.animations.length,0);assert.equal(f.view.model.balance,'777.00');assert.equal(f.session.pending.roundToken,newer.roundToken);assert.equal(JSON.parse(f.storage.getItem(f.session.key)).roundToken,newer.roundToken);assert.equal(f.app.read().busy,false);
});

test('MH10 cancels old reveal/celebration waiters without painting a new account with an old win',async()=>{
 for(const celebrate of [false,true]){
  const f=await fixture();f.setHandler(async(_,request)=>{const result=receipt(request,{win:celebrate?'25.00':'5.00'});f.state.balance=result.balanceAfter;return result;});
  const done=f.app.spin();await turn();if(celebrate){f.view.settle();await turn();assert.ok(f.view.celebration);}
  const state=account();state.sessionGuard=guardB;state.balance='777.00';f.setState(state);f.window.fire('storage',{key:null,storageArea:f.storage});await turn();await done;
  assert.equal(f.view.model.balance,'777.00');assert.equal(f.view.model.win,'0.00');assert.equal(f.view.model.enabled,true);assert.equal(f.app.read().busy,false);
  assert.equal(f.audio.filter(event=>event[0]==='play'&&event[1]==='Win.mp3').length,celebrate?1:0);
 }
});

test('MH10 visibility, blur and pagehide pause presentation/audio and cancel autoplay',async()=>{
 const f=await fixture(),done=f.app.spin();await turn();f.app.setAuto(50);
 f.document.hidden=true;f.document.fire('visibilitychange');assert.equal(f.view.paused,true);assert.equal(f.app.read().autoRemaining,0);assert.deepEqual(f.audio.at(-1),['suspended',true]);
 f.document.hidden=false;f.document.fire('visibilitychange');assert.equal(f.view.paused,false);assert.deepEqual(f.audio.at(-1),['suspended',false]);
 f.window.fire('blur');assert.equal(f.view.paused,true);f.window.fire('focus');assert.equal(f.view.paused,false);
 f.window.fire('pagehide');assert.equal(f.view.paused,true);f.window.fire('pageshow');assert.equal(f.view.paused,false);
 f.view.settle();await done;assert.equal(f.view.model.enabled,true);assert.equal(f.calls.filter(call=>call.payload).length,1);
});

test('MH10 historical subminimum recovery displays its saved stake, then selects a current permitted level',async()=>{
 const saved={gameId:GAME_ID,bet:'0.10',roundToken:token(77),sessionGuard:guardA,...identity},f=await fixture({saved});
 assert.equal(f.view.model.bet,'0.10');assert.equal(f.view.model.enabled,false);assert.equal(f.elements.get('recover').hidden,false);
 f.setHandler(async(_,request)=>{const result=receipt(request,{win:'0.00'});f.state.balance='250.00';f.state.game.betLevels=['0.10','2.00'];return result;});
 const done=f.elements.get('recover').onclick();await turn();assert.equal(f.view.model.bet,'0.10');assert.equal(f.view.model.balance,'250.00');f.view.settle();await done;
 assert.equal(f.view.model.bet,'2.00');assert.equal(f.view.model.enabled,true);const post=f.calls.find(call=>call.payload);assert.equal(post.payload.bet,'0.10');assert.equal(post.payload.roundToken,saved.roundToken);assert.equal(post.payload.replayOnly,true);
});

test('MH10 idle return preserves same-account media but clears an old account modal and win',async()=>{
 for(const changed of [false,true]){
  const f=await fixture();f.view.set({win:'5.00'});f.app.gambleMenu();assert.equal(f.elements.get('menu').open,true);
  const stops=f.audio.filter(event=>event[0]==='stop').length;
  f.window.fire('blur');if(changed){const state=account();state.sessionGuard=guardB;state.balance='777.00';f.setState(state);}
  f.window.fire('focus');await turn();assert.equal(f.view.paused,false);assert.equal(f.view.model.enabled,true);
  assert.equal(f.audio.filter(event=>event[0]==='stop').length,stops+(changed?1:0));
  assert.equal(f.view.model.win,changed?'0.00':'5.00');assert.equal(f.elements.get('menu').open,!changed);assert.equal(f.view.model.balance,changed?'777.00':'100.00');
 }
});

test('MH10 old gamble callback cannot repaint or close a newer account menu',async()=>{
 const f=await fixture(),response=deferred();f.session.account.round={result:{roundId:token(100)},gamble:{available:true,attempt:0,stake:'5.00'}};
 f.setHandler(()=>response.promise);f.app.gambleMenu();const row=f.elements.get('menu-body').children.find(child=>child.className==='gamble'),done=row.children[0].onclick();await turn();
 const old=structuredClone(f.session.pending),state=account();state.sessionGuard=guardB;state.balance='777.00';state.round={result:{roundId:token(200)},gamble:{available:true,attempt:0,stake:'6.00'}};
 f.setState(state);f.storage.removeItem(f.session.key);f.window.fire('storage',{key:f.session.key,storageArea:f.storage});await turn();f.app.gambleMenu();assert.equal(f.elements.get('menu').open,true);
 response.resolve({roundId:old.roundId,choice:old.choice,attempt:1,maxAttempts:5,revealed:'RED',won:true,payout:'10.00',balanceAfter:'105.00',walletReceipt:{currency:'ETB',balanceBefore:'100.00',chargedStake:'5.00',finalWin:'10.00',balanceAfter:'105.00'}});await done;
 assert.equal(f.view.model.balance,'777.00');assert.equal(f.view.model.win,'0.00');assert.equal(f.elements.get('menu').open,true);assert.equal(f.session.account.sessionGuard,guardB);assert.equal(f.app.read().busy,false);
});
