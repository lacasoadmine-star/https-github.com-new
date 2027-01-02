import {JSDOM} from 'jsdom';
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {readFileSync as read} from 'node:fs';
import {setTimeout as wait} from 'node:timers/promises';
import {games} from './games.mjs';
const root=resolve(process.argv[2]);
const {assets}=await import(root+'/assets.mjs');
const {videoAssets}=await import(root+'/video-assets.mjs');
const ui=games(assets,videoAssets(assets));
const cat=process.argv[4]?read(process.argv[4],'utf8'):ui['dashboard-catalogue.mjs'];
const first=JSON.parse(read(process.argv[3]+'/0.json')),second=JSON.parse(read(process.argv[3]+'/48.json'));
const all='/api/csa/lobby?offset=0&filter=all';
async function run(kind){
 const w=new JSDOM('<body data-portal-view="games"></body>',{url:'https://superwinn.net/?view=games',pretendToBeVisual:true}).window;
 Object.assign(globalThis,{window:w,document:w.document,location:w.location,localStorage:w.localStorage,sessionStorage:w.sessionStorage,
  MutationObserver:w.MutationObserver,matchMedia:q=>({matches:false}),Event:w.Event,requestAnimationFrame:w.requestAnimationFrame.bind(w),
  cancelAnimationFrame:w.cancelAnimationFrame.bind(w),IntersectionObserver:class{observe(){}unobserve(){}disconnect(){}}});
 w.matchMedia=globalThis.matchMedia;
 w.Element.prototype.scrollTo=function(){};w.scrollTo=()=>{};
 let requests=0,resolveLate,firstOptions;
 globalThis.fetch=async (url,options)=>{
  assert.equal(options.credentials,'omit');
  if(url===all){
   requests++;
   if(requests===1){
    firstOptions=options;
    if(kind==='offline')throw Error('temporary connection failure');
    if(kind==='stalled')return new Promise((_,reject)=>options.signal.addEventListener('abort',()=>reject(Error('timed out'))));
    if(kind==='late')return new Promise(f=>{resolveLate=f});
    if(kind==='hidden')Object.defineProperty(w.document,'visibilityState',{configurable:true,value:'hidden'});
    return new Response('',{status:kind==='blocked'?403:kind==='rate'?429:kind==='gateway'?502:503,headers:kind==='rate'?{'Retry-After':'2'}:{}});
   }
   return Response.json(first);
  }
  if(url==='/api/csa/lobby?offset=48&filter=all')return Response.json(second);
  if(url.includes('q=')||url.includes('favorites'))return Response.json({...first,total:0,games:[]});
  throw Error('Unexpected request '+url);
 };
 const stubs=`const createLiveHeader=()=>({element:document.createElement('div'),dispose(){}});
 const createPromotions=()=>document.createElement('div');
 const liveWinnersPanel=createLiveHeader,readLikedGames=()=>new Set();`;
 const source=ui['catalogue-first-page.mjs']+'\n'+stubs+'\n'+cat.replace(/^import .*$/gm,'')+'\n// '+kind;
 const mod=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
 function createCard(g){const card=document.createElement('article');card.dataset.catalogGame=g.id;return card;}
 const dashboard=mod.createDashboard({createCard,getFavorites:()=>new Set(),openDetails(){},source:'test'});
 const grid=dashboard.element;document.body.append(grid);
 const tab=grid.querySelector('#csa-tab-all');
 const search=grid.querySelector('input[type=search]');
 const count=()=>dashboard.selectedGames().length;
 const input=()=>{search.value='nomatch';search.dispatchEvent(new w.Event('input'));};
 const visibility=()=>document.dispatchEvent(new w.Event('visibilitychange'));
 try{
  await wait(20);assert.equal(requests,1);assert.equal(firstOptions.priority,'high');assert.equal(count(),0);
  if(kind==='hidden'){
   await wait(330);assert.equal(requests,1);Object.defineProperty(document,'visibilityState',{configurable:true,value:'visible'});visibility();await wait(80);
  }else if(kind==='blocked'||kind==='rate'){
   visibility();await wait(420);assert.equal(requests,1);assert.equal(count(),0);return;
  }else if(kind==='late'){
   tab.click();tab.click();assert.equal(requests,1);input();await wait(190);
   resolveLate(Response.json(first));await wait(50);assert.equal(count(),0);tab.click();await wait(80);
  }else await wait(kind==='stalled'?5650:600);
  assert.equal(requests,2);assert.equal(count(),48);assert.equal(grid.dataset.connection,'ready');
  tab.click();tab.click();assert.equal(requests,2);
  input();await wait(170);assert.equal(count(),0);tab.click();
  assert.equal(search.value,'');assert.equal(count(),48);await wait(60);
  grid.querySelector('[data-catalog-more]').click();await wait(80);
  assert.equal(count(),96);assert.equal(new Set(dashboard.selectedGames().map(g=>g.id)).size,96);
 }finally{dashboard.dispose();w.close();}
}
for(const kind of ['gateway','offline','hidden','late','blocked','rate','stalled']){
 await run(kind);console.log('PASS',kind);
}
