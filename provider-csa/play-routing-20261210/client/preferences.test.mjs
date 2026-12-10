import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
import {test} from 'node:test';

const source=await fs.readFile(new URL('./preferences.mjs',import.meta.url),'utf8');
const A='/games/csa_58069',B='/games/csa_58059';

async function fixture(){
 const state={submissions:[],forms:[],links:[],pending:new Map(),submitError:null};
 const win=new EventTarget();
 function element(tag){
  const el={tag,dataset:{},attributes:new Map(),removed:false,children:[],append(child){this.children.push(child);},setAttribute(name,value){this.attributes.set(name,value);},removeAttribute(name){this.attributes.delete(name);},remove(){this.removed=true;}};
  if(tag==='form')el.submit=function(){state.submissions.push(this.action);if(state.submitError)throw state.submitError;};
  return el;
 }
 const doc={createElement:element,body:{append(form){state.forms.push(form);}},querySelectorAll(selector){assert.equal(selector,'[data-launching]');return state.links.filter(link=>link.dataset.launching);}};
 const location={href:'https://superwinn.net/',origin:'https://superwinn.net'};
 const context=vm.createContext({window:win,document:doc,location,URL,Event,sessionStorage:{setItem:(k,v)=>state.pending.set(k,v),getItem:k=>state.pending.get(k)??null},localStorage:{getItem:()=>null}});
 const mod=new vm.SourceTextModule(source,{context});await mod.link(()=>{throw Error('Unexpected import');});await mod.evaluate();
 function link(path){
  const el=element('a'),handlers=new Map();el.href=new URL(path,location.href).href;el.messages=[];
  el.addEventListener=(name,handler)=>handlers.set(name,handler);el.parentElement={querySelector:()=>el.messages.find(message=>!message.removed)??null};el.after=message=>el.messages.push(message);
  el.click=()=>handlers.get('click')({button:0,preventDefault(){}});state.links.push(el);mod.namespace.preparePlayLink(el);return el;
 }
 return {...state,state,win,begin:mod.namespace.beginPlay,link};
}

test('same game repeated taps share one submission and Promise',async()=>{
 const f=await fixture();const first=f.begin(A),repeat=f.begin(A);assert.equal(first,repeat);await first;
 assert.deepEqual(f.state.submissions,[A]);assert.equal(JSON.parse(f.state.pending.get('nextwin:pending-play:v1')).path,A);
});

test('different game rejects without aliasing or submitting a competing grant',async()=>{
 const f=await fixture();const first=f.begin(A),different=f.begin(B);assert.notEqual(different,first);
 await assert.rejects(different,error=>error.code==='PLAY_LAUNCH_IN_PROGRESS');await first;
 assert.deepEqual(f.state.submissions,[A]);assert.equal(f.begin(A),first);assert.equal(JSON.parse(f.state.pending.get('nextwin:pending-play:v1')).path,A);
});

test('different-game link unlocks itself while preserving the first pending launch',async()=>{
 const f=await fixture();const first=f.link(A),different=f.link(B);await first.click();await different.click();
 assert.equal(first.dataset.launching,'1');assert.equal(first.attributes.get('aria-busy'),'true');
 assert.equal(different.dataset.launching,undefined);assert.equal(different.attributes.has('aria-busy'),false);
 assert.equal(different.messages.length,1);assert.equal(different.messages[0].attributes.get('role'),'alert');
 assert.equal(different.messages[0].textContent,'A game is already opening. Please wait.');assert.deepEqual(f.state.submissions,[A]);
});

test('failed form submission removes its form and releases the lock for another game',async()=>{
 const f=await fixture();f.state.submitError=Error('Submission failed');await assert.rejects(f.begin(A),/Submission failed/);
 assert.equal(f.state.forms[0].removed,true);f.state.submitError=null;await f.begin(B);assert.deepEqual(f.state.submissions,[A,B]);
});

test('pageshow restores link controls and allows a fresh different-game launch',async()=>{
 const f=await fixture();const first=f.link(A);await first.click();f.win.dispatchEvent(new Event('pageshow'));
 assert.equal(first.dataset.launching,undefined);assert.equal(first.attributes.has('aria-busy'),false);
 await f.begin(B);assert.deepEqual(f.state.submissions,[A,B]);
});

test('pagehide resets the navigation lock without creating another request',async()=>{
 const f=await fixture();await f.begin(A);f.win.dispatchEvent(new Event('pagehide'));assert.deepEqual(f.state.submissions,[A]);
 await f.begin(B);assert.deepEqual(f.state.submissions,[A,B]);
});

test('a late rejected old launch cannot clear a newer restored-page lock',async()=>{
 const f=await fixture();f.state.submitError=Error('Old submission failed');const old=f.begin(A);const rejected=assert.rejects(old,/Old submission failed/);
 f.win.dispatchEvent(new Event('pageshow'));f.state.submitError=null;const current=f.begin(B);await Promise.all([rejected,current]);
 assert.equal(f.begin(B),current);await assert.rejects(f.begin(A),error=>error.code==='PLAY_LAUNCH_IN_PROGRESS');assert.deepEqual(f.state.submissions,[A,B]);
});

test('invalid paths do not replace an existing valid launch',async()=>{
 const f=await fixture();const first=f.begin(A);await assert.rejects(f.begin('https://example.com/game'),/Select a game/);assert.equal(f.begin(A),first);assert.deepEqual(f.state.submissions,[A]);
});
