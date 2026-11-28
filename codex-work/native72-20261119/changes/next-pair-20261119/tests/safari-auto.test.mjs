import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';

// Execute the actual retained Safari modal functions. Only DOM/session/output
// boundaries are synthetic; no live transport or wallet is available here.
const source=await readFile(new URL('../safari/game.mjs',import.meta.url),'utf8');
const controls=source.slice(source.indexOf('function T('),source.indexOf('function ve('));
class Element {
 constructor(tag='div'){this.tagName=tag;this.children=[];this.open=false;this.classList={toggle(){}};this.checked=false;this.value='';}
 append(...children){this.children.push(...children);}
 replaceChildren(...children){this.children=[...children];}
 querySelectorAll(tag){return this.children.filter(child=>child.tagName===tag);}
 contains(node){return this.children.includes(node)||this.children.some(child=>child?.contains?.(node));}
 showModal(){this.open=true;}
 close(){this.open=false;}
}
function fixture(){
 const body=new Element(),dialog=new Element('dialog'),title=new Element(),calls=[];
 const state={epoch:0,generation:1,guard:'session-a',visual:0};
 const context=vm.createContext({
  h:{phase:'ready',account:{balance:'100.00',game:{betLevels:['1.00']}},stop(){}},
  f:{busy:false,stop(){}},m:null,_:true,pageFocused:true,g:body,S:dialog,
  document:{hidden:false,createElement:tag=>new Element(tag),createTextNode:text=>String(text)},
  b:()=>title,L(){},w(){},j:auto=>calls.push({...auto}),
  d:amount=>BigInt(amount.replace('.','')),
  runBinding:()=>({...state}),currentRun:owner=>Object.keys(state).every(key=>state[key]===owner[key]),
 });
 vm.runInContext(controls,context);
 return {context,body,dialog,calls,state,open:()=>vm.runInContext('Ie()',context)};
}
test('Safari AUTO count selection waits for current START PLAY',()=>{
 const f=fixture();f.open();
 const counts=f.body.children.find(child=>child.className==='choices');counts.children[1].onclick();
 assert.equal(f.dialog.open,true);assert.equal(f.calls.length,0);assert.equal(f.context.m,null);
 f.body.children.find(child=>child.textContent==='START PLAY').onclick();
 assert.equal(f.calls.length,1);assert.equal(f.calls[0].left,50);assert.equal(f.dialog.open,false);
});
test('Safari stale, hidden, blurred or disconnected AUTO START never submits or arms',()=>{
 for(const reason of ['hidden','blurred','closed','other-menu','account','pending']){
  const f=fixture();f.open();const start=f.body.children.find(child=>child.textContent==='START PLAY');
  if(reason==='hidden')f.context.document.hidden=true;
  if(reason==='blurred')f.context.pageFocused=false;
  if(reason==='closed')f.dialog.close();
  if(reason==='other-menu')f.body.replaceChildren();
  if(reason==='account')f.state.generation++;
  if(reason==='pending')f.context.h.phase='uncertain';
  start.onclick();assert.equal(f.calls.length,0,reason);assert.equal(f.context.m,null,reason);
 }
});
