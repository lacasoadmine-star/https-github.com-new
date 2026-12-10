import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
import {test} from 'node:test';

const root=new URL('./',import.meta.url),dependencies=new URL('../client-audit/',import.meta.url);
const grant='11111111-1111-4111-8111-111111111111';
const flush=()=>new Promise(resolve=>setImmediate(resolve));
class Element extends EventTarget {setAttribute(){}removeAttribute(){}remove(){this.removed=true;}}

async function fixture(end='ok'){
 const state={requests:[],timers:new Map(),now:10000,resolveEnd:null};
 const win=new EventTarget(),doc=new EventTarget(),frame=new Element(),exit=new Element(),status=new Element(),resume=new Element();
 const location={href:'https://superwinn.net/games/csa_58069',origin:'https://superwinn.net',replace(path){this.replaced=path;}};
 exit.href='https://superwinn.net/?view=games';frame.contentWindow={};win.location=location;win.history={state:null,pushState(value){this.state=value;}};
 doc.hidden=false;doc.body={dataset:{playId:grant}};doc.querySelector=()=>frame;doc.getElementById=id=>({exit,connection:status,'retry-play':resume}[id]);
 const response=(code=200)=>({ok:code===200,status:code,json:async()=>({active:true})});
 let nextTimer=0;
 const context=vm.createContext({window:win,document:doc,location,URL,AbortSignal,console,sessionStorage:{removeItem(){}},performance:{now:()=>state.now},setTimeout:(fn,delay)=>{state.timers.set(++nextTimer,{fn,delay});return nextTimer;},clearTimeout:id=>state.timers.delete(id),fetch:(url,options)=>{
  const body=JSON.parse(options.body);state.requests.push({url,options,body});
  if(body.action==='heartbeat')return Promise.resolve(response());
  if(end==='pending')return new Promise(resolve=>{state.resolveEnd=resolve;});
  if(end==='reject')return Promise.reject(Error('Connection failed'));
  if(end==='throw')throw Error('Connection failed synchronously');
  return Promise.resolve(response(end==='503'?503:200));
 }});
 const modules=new Map();
 async function module(name){
  if(modules.has(name))return modules.get(name);
  const path=new URL(name,name==='play-session-v3.mjs'?root:dependencies);
  const result=new vm.SourceTextModule(await fs.readFile(path,'utf8'),{context,identifier:name});modules.set(name,result);
  await result.link(specifier=>module(specifier.split('/').pop().split('?')[0]));return result;
 }
 await(await module('play-session-v3.mjs')).evaluate();await flush();
 return {state,win,doc,frame,exit,location};
}

function clickExit(f){const event=new Event('click',{cancelable:true});f.exit.dispatchEvent(event);return event;}
function endRequest(f){return f.state.requests.filter(r=>r.body.action==='end');}
function assertExit(f){
 assert.equal(f.frame.removed,true);assert.equal(f.frame.inert,true);assert.equal(f.location.replaced,f.exit.href);assert.equal(f.state.timers.size,0);
 const records=endRequest(f);assert.equal(records.length,1);assert.equal(records[0].url,'/api/csa/play-session');assert.equal(records[0].body.id,grant);
 assert.equal(records[0].options.keepalive,true);assert.equal(records[0].options.credentials,'same-origin');assert.equal(records[0].options.headers['x-play-exit'],'explicit');
}

test('Exit navigates immediately while the authenticated end response is still pending',async()=>{
 const f=await fixture('pending');assert.equal(clickExit(f).defaultPrevented,true);assertExit(f);assert.equal(typeof f.state.resolveEnd,'function');
});
for(const failure of ['reject','throw','503'])test('Exit still closes the local game and navigates when end '+failure,async()=>{
 const f=await fixture(failure);clickExit(f);await flush();assertExit(f);
});
test('repeated Exit clicks send only one end request',async()=>{
 const f=await fixture('pending');clickExit(f);clickExit(f);assertExit(f);
});
test('browser Back keeps the same scoped end-and-navigate behavior',async()=>{
 const f=await fixture('pending');f.win.dispatchEvent(new Event('popstate'));assertExit(f);
});
test('visibility/page transitions continue to pause checks without ending the session',async()=>{
 const f=await fixture();f.win.dispatchEvent(new Event('pagehide'));f.doc.hidden=true;f.doc.dispatchEvent(new Event('visibilitychange'));await flush();
 assert.equal(endRequest(f).length,0);assert.equal(f.frame.removed,undefined);assert.equal(f.location.replaced,undefined);
});
