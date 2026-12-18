import test from 'node:test';
import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';
import {queries,enterGames} from '../restore-games-20261215/search-brand.mjs';

test('24 public terms resolve only to website sections',()=>{
 assert.equal(Object.keys(queries).length,24);
 assert.equal(new Set(Object.keys(queries).map(s=>s.toLowerCase())).size,24);
 for(const intent of Object.values(queries))assert.ok(['home','games','virtual','mobile','login','register','promotions','deposit','withdraw'].includes(intent));
 assert.equal(queries['Superwin.net'],'home');
 assert.equal(queries['Superwin APK'],'mobile');
 assert.equal(queries['Superwin sports'],'virtual');
});

function loadEntry(search,{playing=false,interrupt=false,meta=false}={}){
 const calls=[],listeners={},location={pathname:'/',search,hash:''};
 const field={value:'',getClientRects:()=>[1],dispatchEvent(e){calls.push([e.type,this.value])},closest(){return null}};
 const game={textContent:'777GAMES',click(){calls.push('games');document.body.dataset.portalView='games'}};
 const document={body:{dataset:{portalView:'home'},hasAttribute:()=>playing},
   querySelector:s=>s.startsWith('meta')?(meta?{content:'games'}:null):s.startsWith('#zplay')?field:null,
   querySelectorAll:()=>[game]};
 const window={addEventListener:(e,fn)=>listeners[e]=fn,removeEventListener:e=>delete listeners[e]};
 const history={state:{screen:3},replaceState:(s,t,path)=>{assert.equal(s.screen,3);calls.push(path);location.search=''}};
 let next;
 const env={URLSearchParams,location,history,document,window,Event:class{constructor(type){this.type=type}},
   requestAnimationFrame(cb){next=cb;return 3},cancelAnimationFrame(){next=null},
   MutationObserver:class{observe(){}disconnect(){}},clearTimeout(){},setTimeout(){}};
 runInNewContext('('+enterGames.toString()+')()',env);
 if(interrupt)listeners.pointerdown?.();
 for(let i=0;i<4;i++)next?.();
 return calls;
}
test('Games starts once even with an already mounted Home catalogue',()=>{
 assert.deepEqual(loadEntry('?view=games'),['games','/']);
 assert.deepEqual(loadEntry('',{meta:true}),['games']);
 for(const term of [...Object.keys(queries),'MultiHot5','Shelby Online Video Slot','<i>']) {
  assert.deepEqual(loadEntry('?q='+encodeURIComponent(term)),['games',['input',term],'/']);
 }
});
test('Play and user navigation take precedence over delayed page hydration',()=>{
 for(const query of ['','?view=promotions','?view=login','?q=a&q=b','?q=a&signed_out=1','?q='+'a'.repeat(101),'?view=games&return_to=a'])assert.deepEqual(loadEntry(query),[]);
 for(const opts of [{playing:true},{interrupt:true}])assert.deepEqual(loadEntry('?q=Superwin+login',opts),[]);
});
