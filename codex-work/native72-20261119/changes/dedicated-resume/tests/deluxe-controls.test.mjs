import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {installOfficialAutoBetPresentation} from '../games/deluxe/deluxe-controls.mjs';
import {installOfficialAutoBetPresentation as installHabeshaControls} from '../games/habesha/official-auto-bet-presentation.mjs';

// An event-capable DOM fixture exercises the actual adapter. It has no wallet,
// network, browser globals or mechanism that can submit a production round.
class Element {
 constructor(tag='div'){this.tagName=tag;this.children=[];this.dataset={};this.attributes=new Map();this.events=new Map();this.classes=new Set();this.classList={add:(...xs)=>xs.forEach(x=>this.classes.add(x)),toggle:(x,v)=>v?this.classes.add(x):this.classes.delete(x)};this.style={values:new Map(),setProperty(name,value){this.values.set(name,value);}};this.hidden=false;this.disabled=false;this.open=false;this.value='';this.validity='';}
 append(...items){for(const item of items){item.parent=this;this.children.push(item);}}
 replaceChildren(...items){this.children=[];this.append(...items);}
 addEventListener(type,fn,{signal}={}){const entry={fn,signal};this.events.set(type,[...(this.events.get(type)||[]),entry]);}
 fire(type,event={target:this}){for(const {fn,signal} of this.events.get(type)||[])if(!signal?.aborted)fn(event);if(type==='click'&&this.parent)this.parent.fire(type,event);}
 setAttribute(key,value){this.attributes.set(key,String(value));}
 getAttribute(key){return this.attributes.get(key)??null;}
 matches(selector){return selector==='button[data-bet]'&&this.tagName==='button'&&this.dataset.bet!==undefined;}
 closest(selector){return selector==='button[data-bet]:not(:disabled)'&&this.matches('button[data-bet]')&&!this.disabled?this:this.parent?.closest(selector)||null;}
 getBoundingClientRect(){return {width:1366,height:768,top:26,left:0,bottom:794};}
 close(){this.open=false;}
 focus(){this.focused=true;}
 remove(){if(this.parent)this.parent.children=this.parent.children.filter(x=>x!==this);}
 setCustomValidity(value){this.validity=value;}
 reportValidity(){return !this.validity&&(!this.required||!!this.value)&&(!this.value||new RegExp('^(?:'+this.pattern+')$').test(this.value));}
}
function fixture({install=installOfficialAutoBetPresentation,gameId='multi_hot_5_deluxe_native',windowProperties={},documentProperties={}}={}){
 const nodes=new Map(),head=new Element('head');
 for(const id of ['auto-dialog','settings','bets','bet-options','machine']){const n=new Element();n.id=id;nodes.set(id,n);}
 const settings=nodes.get('settings'),bets=nodes.get('bets'),options=nodes.get('bet-options');settings.append(bets);bets.append(options);
 for(const [index,bet] of ['0.05','0.10','0.20','0.30','0.40','0.50','0.60','0.80','1.00'].entries()){const b=new Element('button');b.dataset.bet=bet;b.setAttribute('aria-pressed',String(index===0));options.append(b);}
 const win=new Element();win.innerHeight=900;win.MutationObserver=win.ResizeObserver=class{observe(){}disconnect(){}};Object.assign(win,windowProperties);
 const document={head,defaultView:win,getElementById:id=>nodes.get(id),createElement:tag=>new Element(tag),...documentProperties};
 const presentation=install(document,gameId);
 const find=(root,match)=>{for(const child of root.children){if(match(child))return child;const found=find(child,match);if(found)return found;}return null;};
 const byClass=name=>find(nodes.get('auto-dialog'),n=>n.className===name);
 return {nodes,options,settings,presentation,byClass,find,head};
}
test('Deluxe count selection waits for START PLAY and retains all stop thresholds',()=>{
 const f=fixture();try{
  const choices=f.byClass('official-auto-counts'),start=f.byClass('official-auto-start');let starts=0;start.addEventListener('click',()=>starts++);
  assert.deepEqual(choices.children.map(n=>Number(n.dataset.autoCount)),[25,50,100,500,1000]);
  assert.equal(f.presentation.readAutoOptions().count,100);
  choices.children[0].fire('click');assert.equal(f.presentation.readAutoOptions().count,25);assert.equal(starts,0);
  assert.equal(choices.children[0].getAttribute('aria-pressed'),'true');assert.equal(choices.children[2].getAttribute('aria-pressed'),'false');
  assert.ok(choices.children.every(n=>n.dataset.auto===undefined));
  start.fire('click');assert.equal(starts,1);
 }finally{f.presentation.destroy();}
});
test('enabled stop thresholds reject zero, invalid decimals and blank input',()=>{
 const f=fixture();try{
  const row=f.byClass('official-auto-row'),check=f.find(row,n=>n.className==='official-auto-check'),input=f.find(row,n=>n.className==='official-auto-input');
  assert.equal(input.disabled,true);assert.equal(f.presentation.readAutoOptions().stopWin,null);
  check.checked=true;check.fire('change');assert.equal(input.disabled,false);assert.equal(input.required,true);
  for(const value of ['', '0','0.00','-1','1.001','1e3']){input.value=value;assert.equal(f.presentation.readAutoOptions(),null,value);}
  input.value=' 1.25 ';assert.equal(f.presentation.readAutoOptions().stopWin,'1.25');
  check.checked=false;check.fire('change');assert.equal(f.presentation.readAutoOptions().stopWin,null);
 }finally{f.presentation.destroy();}
});
test('right-side bet list displays five actual allowed levels, scrolls and closes on selection',()=>{
 const f=fixture();try{
  const visible=()=>f.options.children.filter(n=>!n.hidden).map(n=>n.dataset.bet);
  assert.deepEqual(visible(),['0.05','0.10','0.20','0.30','0.40']);
  const next=f.nodes.get('bets').children.find(n=>n.className==='official-bet-down');next.fire('click');assert.deepEqual(visible(),['0.10','0.20','0.30','0.40','0.50']);
  f.settings.open=true;f.options.children[3].fire('click');assert.equal(f.settings.open,false);
  f.options.children.forEach(n=>n.setAttribute('aria-pressed',String(n.dataset.bet==='1.00')));f.presentation.updateBetOptions();
  assert.deepEqual(visible(),['0.40','0.50','0.60','0.80','1.00']);assert.equal(next.disabled,true);
 }finally{f.presentation.destroy();}
});

const habeshaArt=JSON.parse(await readFile(new URL('../../../live-frontend/zplay-native-machines-20261119-habesha-r4/habesha-art.json',import.meta.url),'utf8'));
const habeshaCss=await readFile(new URL('../games/habesha/official-auto-bet.css',import.meta.url),'utf8');
const turn=()=>new Promise(resolve=>setImmediate(resolve));
function deferred(){let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};}
function habeshaFixture(t,{art=habeshaArt}={}){
 const images=[],fonts=[];
 const families=new Set([...habeshaCss.matchAll(/@font-face\{font-family:'([^']+)'/g)].map(match=>match[1]));
 t.mock.method(globalThis,'fetch',async()=>({ok:true,json:async()=>art}));
 class Image{
  decode(){const gate=deferred();images.push({image:this,resolve:()=>{this.naturalWidth=100;this.naturalHeight=100;gate.resolve();},reject:gate.reject});return gate.promise;}
 }
 const f=fixture({install:installHabeshaControls,gameId:'habesha_fortune_5_native',windowProperties:{Image},documentProperties:{fonts:{load(spec){
  const family=spec.match(/"([^"]+)"/)[1];
  if(!families.has(family))return Promise.resolve([]);
  const gate=deferred();fonts.push({family,resolve:()=>gate.resolve([{family}])});return gate.promise;
 }}}});
 t.after(()=>f.presentation.destroy());return {...f,images,fonts};
}
test('Habesha ready waits for decoded dialog artwork, stylesheet and both own fonts before START selection',async t=>{
 const f=habeshaFixture(t);let ready=false;f.presentation.ready.then(()=>{ready=true;});await turn();
 assert.equal(f.images.length,19);assert.equal(ready,false);assert.equal(f.fonts.length,0);
 const loaded=new Set(f.images.map(item=>item.image.src.split('/').at(-1)));
 for(const name of ['AutoPlay/Checkbox','AutoPlay/Input','AutoPlay/Save','Bets/Popup'])assert.ok(loaded.has(Object.values(habeshaArt.sprites).find(entry=>entry.name===name).path),name);
 const assigned=new Set([...f.nodes.get('auto-dialog').style.values.keys(),...f.settings.style.values.keys()]);
 for(const [,variable]of habeshaCss.matchAll(/var\((--native-[\w-]+)/g))assert.ok(assigned.has(variable),'Unmapped CSS artwork '+variable);
 for(const item of f.images.slice(0,-1))item.resolve();f.head.children[0].fire('load');await turn();
 assert.deepEqual(f.fonts.map(item=>item.family),['Habesha Intro Caps','Habesha Intro Regular']);
 f.fonts[0].resolve();await turn();assert.equal(ready,false);
 f.images.at(-1).resolve();await turn();assert.equal(ready,false,'A missing regular font must hold readiness');
 f.fonts[1].resolve();await f.presentation.ready;
 assert.equal(f.nodes.get('auto-dialog').dataset.nativeDialogReady,'true');assert.equal(f.settings.dataset.nativeBetReady,'true');
 const choices=f.byClass('official-auto-counts'),start=f.byClass('official-auto-start');let starts=0;start.addEventListener('click',()=>starts++);
 assert.equal(f.presentation.readAutoOptions().count,100);choices.children[1].fire('click');
 assert.equal(f.presentation.readAutoOptions().count,50);assert.equal(starts,0);start.fire('click');assert.equal(starts,1);
});
test('Habesha failed image decoding rejects readiness instead of reporting incomplete artwork ready',async t=>{
 const f=habeshaFixture(t),rejected=assert.rejects(f.presentation.ready,/BROKEN_START_ART/);await turn();
 const save=Object.values(habeshaArt.sprites).find(entry=>entry.name==='AutoPlay/Save').path;
 for(const item of f.images)if(item.image.src.endsWith('/'+save))item.reject(Error('BROKEN_START_ART'));else item.resolve();
 await rejected;assert.equal(f.nodes.get('auto-dialog').dataset.nativeDialogReady,undefined);assert.equal(f.settings.dataset.nativeBetReady,undefined);
});
test('Habesha validates the required AUTO sprite set before starting image loads',async t=>{
 const art=structuredClone(habeshaArt);for(const [key,entry]of Object.entries(art.sprites))if(entry.name==='AutoPlay/Checkbox')delete art.sprites[key];
 const f=habeshaFixture(t,{art});await assert.rejects(f.presentation.ready,/HABESHA_AUTO_ASSET_MISSING:Checkbox/);
 assert.equal(f.images.length,0);assert.equal(f.nodes.get('auto-dialog').dataset.nativeDialogReady,undefined);
});
