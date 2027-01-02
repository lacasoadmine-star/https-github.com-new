import {JSDOM} from 'jsdom';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
const base=process.argv[2];
assert(base && /^[a-zA-Z0-9_./-]+$/.test(base));
const {videoAssets,sheetControls}=await import((base.startsWith('/')?base:'./'+base)+'/video-assets.mjs');
const {assets}=await import((base.startsWith('/')?base:'./'+base)+'/assets.mjs');
const {playAssets,annotateEtb,etbNotice}=await import((base.startsWith('/')?base:'./'+base)+'/play-intent.mjs');
const {displayAssets,continueGrid}=await import((base.startsWith('/')?base:'./'+base)+'/play-display.mjs');
const ui=displayAssets(videoAssets(assets,true),playAssets(assets),assets,true);
const entry=ui;
const dom=new JSDOM('<!DOCTYPE html><body><button id="opener">Card</button></body>',{url:'https://superwinn.net/?view=games',pretendToBeVisual:true});
const {window:w}=dom;const doc=w.document;
let width=390;
w.matchMedia=q=>({matches:q.includes('max-width')?width<=760:width>=900});
w.scrollTo=()=>{};
w.Element.prototype.scrollTo=function(x,y){this.scrollTop=y;this.scrollLeft=x;};
w.Element.prototype.setPointerCapture=function(id){this.grab=id};
w.Element.prototype.hasPointerCapture=function(id){return this.grab===id};
w.Element.prototype.releasePointerCapture=function(id){this.grab=null};
let io;
Object.assign(globalThis,{window:w,document:doc,scrollX:0,scrollY:512,location:w.location,requestAnimationFrame:f=>f(),matchMedia:w.matchMedia,Event:w.Event,sessionStorage:w.sessionStorage,localStorage:w.localStorage,IntersectionObserver:class{constructor(cb){io=cb}observe(){}disconnect(){}}});
const compile=s=>import('data:text/javascript;base64,'+Buffer.from(s).toString('base64'));
const cat=fs.readFileSync('ui/from-dashboard-catalogue.mjs','utf8');
const {publicGame}=await compile(cat.slice(cat.indexOf('const validId='),cat.indexOf('function records'))+cat.slice(cat.indexOf('function recordedTitle'),cat.indexOf('function exactPage'))+'\nexport {publicGame};');
const {createWinnersPanel}=await compile(ui['dashboard-live.mjs']);
let src=fs.readFileSync('ui/existing.mjs','utf8');
if(!src.includes(etbNotice))src=annotateEtb(src);
src=src.slice(src.indexOf('const CATALOG_RELEASE='),src.indexOf('function cardFor(')).replace('import.meta.url','location.href');
const mod=await compile(entry['preferences.mjs']+'\n'+src+'\nfunction render(){};export {openDetails}');
const {openDetails}=mod;
sheetControls(doc,w);
const item=publicGame({id:'csa_69877',title:'Multi Hot 10',accountPath:'/games/csa_69877',playPath:'/games/csa_69877',status:'available',cover:'/apple-touch-icon.png'});
const $=s=>doc.querySelector(s),sheet=()=>$('dialog'),header=()=>$('.restored-sheet-header');
const send=(type,x,y)=>header().dispatchEvent(Object.assign(new w.MouseEvent(type,{bubbles:true,clientX:x,clientY:y}),{pointerId:1}));
let launches=0;
globalThis.fetch=async (p,options)=>{assert.equal(options.method,'POST');assert.equal(options.body,'mode=real');assert.equal(p,item.playPath);launches++;await wait(5);return Response.json({error:'PLAY_CHECK_UNAVAILABLE'},{status:503});};
for(width of [320,360,390,412,430,760,1024,1440]){
 openDetails(item,$('#opener'));assert.equal($('form').getAttribute('action'),item.playPath);assert(sheet().open);
 $('.restored-sheet-favorite').click();$('.restored-sheet-like').click();
 assert.equal(launches,0);assert(sheet().open);
 for(const [x,y,kind] of [[0,32,'pointerup'],[95,7,'pointerup'],[0,180,'pointercancel']]){
  send('pointerdown',0,0);send('pointermove',x,y);send(kind,x,y);assert(sheet().open);
 }
 send('pointerdown',0,0);send('pointermove',0,160);if(width<=760)assert.equal(sheet().style.getPropertyPriority('translate'),'important');send('pointerup',0,160);assert(!sheet().style.getPropertyValue('translate'));
 assert.equal(sheet().open,width>760);
 if(sheet().open)$('[data-sheet-close]').click();assert(!sheet().open);
}
width=390;openDetails(item,$('#opener'));
const play=$('.restored-sheet-play');
const originalCard=sheet().textContent;
const cover=$('.restored-sheet-art');
sheet().scrollTop=41;
play.click();w.dispatchEvent(new w.Event('pageshow'));play.click();
assert(play.disabled);assert.equal(launches,1);
assert.equal(play.getAttribute('aria-busy'),'true');
assert.equal(sheet().textContent,originalCard);
assert.equal(sheet().scrollTop,41);
assert.equal($('.restored-sheet-art'),cover);assert(!$('.sw-play-progress'));
assert($('[data-sheet-close]')&&!$('[data-sheet-close]').disabled);
await wait(20);assert(!play.disabled);assert.equal(launches,1);assert(!$('.sw-play-progress'));
assert.equal(play.textContent,'Try Play Now again');
play.click();assert.equal(launches,2);assert.equal(play.textContent,'Play Now');assert(!play.title);
await wait(20);assert(!play.disabled);
w.dispatchEvent(new w.Event('pagehide'));assert(!sheet().open);
const visits=[];globalThis.location={href:w.location.href,origin:w.location.origin,assign:url=>visits.push(url)};
globalThis.fetch=async(p,options)=>Response.json({login_url:'/?view=games&return_to='+encodeURIComponent(p)},{status:401});
openDetails(item,$('#opener'));$('.restored-sheet-play').click();await wait(15);
assert.equal(visits.length,1);assert.equal(new URL(visits[0]).searchParams.get('return_to'),item.playPath);
w.dispatchEvent(new w.Event('pagehide'));
// Late results from a closed game cannot navigate to the wrong studio.
const next=publicGame({id:'csa_x2d95704a31638fb',title:'Foxy Hot 20',accountPath:'/games/csa_x2d95704a31638fb',playPath:'/games/csa_x2d95704a31638fb',status:'available',cover:'/apple-touch-icon.png'});
const requests=[];
globalThis.fetch=path=>new Promise(resolve=>requests.push({path,resolve}));
openDetails(item,$('#opener'));assert.equal($('dialog [role=note]').textContent,etbNotice);
$('.restored-sheet-play').click();
assert.equal(requests[0].path,item.playPath);
$('[data-sheet-close]').click();openDetails(next,$('#opener'));assert(!$('dialog [role=note]'));
$('.restored-sheet-play').click();assert.equal(requests.length,1);
const success=path=>Response.json({requested_path:path,path});
requests[0].resolve(success(item.playPath));await wait(15);
assert.equal(visits.length,1);assert.equal(requests.length,2);assert.equal(requests[1].path,next.playPath);
requests[1].resolve(success(next.playPath));await wait(15);
assert.equal(visits.length,2);assert.equal(visits.at(-1),next.playPath);
w.dispatchEvent(new w.Event('pagehide'));
openDetails(next,$('#opener'));$('.restored-sheet-play').click();$('[data-sheet-close]').click();
requests[2].resolve(success(next.playPath));await wait(15);assert.equal(visits.length,2);
assert(!mod.pendingPlay(next.playPath));
for(const [error,message] of [['PROVIDER_CURRENCY_MISMATCH','ETB unavailable'],['PROVIDER_SESSION_INVALID','Session not verified']]){
 globalThis.fetch=async()=>Response.json({error},{status:502});
 openDetails(next,$('#opener'));$('.restored-sheet-play').click();await wait(12);
 assert.equal($('.restored-sheet-play').textContent,message);
 assert(!$('.restored-sheet-play').disabled);
 $('[data-sheet-close]').click();
}
globalThis.location=w.location;
const rows=Object.fromEntries(['month','day'].map(p=>[p,JSON.parse(fs.readFileSync('qa-'+p+'.json'))]));
let offset=0;
globalThis.fetch=async p=>{let d=structuredClone(rows[p.split('=').pop()]);d.updated_at=new Date().toISOString();d.winners[0].amount_minor+=offset;return Response.json(d)};
const lobby=createWinnersPanel({openDetails,publicGame});doc.body.append(lobby.element);
io([{isIntersecting:true}]);await wait(20);
const panel=lobby.element.shadowRoot,rail=panel.querySelector('.rail');
assert.equal(rail.children.length,10);const vals=[...rail.querySelectorAll('strong')].map(e=>Number(e.textContent.replaceAll(' ','').replace('ETB','')));
assert(vals.every((v,i)=>v>=1000&&(!i||v<=vals[i-1])));
const target=rail.firstChild.querySelector('button');
for(const [dx,dy] of [[-75,0],[50,0],[0,100]]){
 for(const [type,x,y] of [['pointerdown',100,125],['pointerup',100+dx,125+dy],['click',100+dx,125+dy]])
  target.dispatchEvent(new w.MouseEvent(type,{bubbles:true,cancelable:true,clientX:x,clientY:y,detail:1}));
 assert(!sheet().open);
}
target.click();assert(sheet().open);$('[data-sheet-close]').click();
const first=rail.firstChild;rail.dispatchEvent(new w.Event('pointerdown'));offset=20000;
await lobby.refresh();assert.equal(first,rail.firstChild);
w.dispatchEvent(new w.Event('pointerup'));rail.scrollLeft=262;rail.dispatchEvent(new w.Event('scroll'));
await wait(100);assert.equal(first,rail.firstChild);await wait(110);assert.notEqual(first,rail.firstChild);assert.equal(rail.scrollLeft,262);
panel.querySelector('[data-period=month]').click();await wait(20);
assert.equal(rail.children.length,10);assert.equal(rail.scrollLeft,0);let history=0;
for(const c of rail.children){
 const h=JSON.parse(c.dataset.result).game.status==='historical';
 c.querySelector('button').click();assert(sheet().open);assert.equal(!!$('dialog form'),!h);
 if(h)history++;$('[data-sheet-close]').click();
}
panel.querySelector('[data-period=day]').click();await wait(20);assert.equal(rail.children.length,10);lobby.dispose();
let onScroll,raf,added=0,ready=false;
const stop=continueGrid({getClientRects:()=>[{}],getBoundingClientRect:()=>({top:830,bottom:874}),isConnected:true,click:()=>{added++;ready=false;}},()=>ready,{
 get scrollY(){return scrollY;},innerHeight:740,addEventListener:(k,v)=>{onScroll=v;},removeEventListener:()=>{onScroll=null;},requestAnimationFrame:f=>{raf=f;return 1;}
});
for(const [y,enabled,count] of [[400,true,0],[510,false,0],[600,true,1],[610,false,1],[550,true,1],[730,true,2]]){
 globalThis.scrollY=y;ready=enabled;onScroll();raf();assert.equal(added,count);
}
stop();assert.equal(onScroll,null);
if(process.argv[3]){
 const root=(base.startsWith('/')?base:'./'+base)+'/';
 const {gameDto}=await import(root+'catalogue.mjs');
 const {catalogueEntry}=await import(root+'directory.mjs');
 const games=JSON.parse(fs.readFileSync(process.argv[3],'utf8'));
 const seen=new Set();
 let active,calls=0,routed=0;
 globalThis.location={href:w.location.href,origin:w.location.origin,assign:path=>{assert.equal(path,active);routed++}};
 globalThis.fetch=async(path,o)=>{
  assert.equal(path,active);assert.equal(o.method,'POST');assert.equal(o.body,'mode=real');
  assert.equal(o.credentials,'same-origin');calls++;
  return success(path);
 };
 for(const game of games){
  active='/games/csa_'+game.game_id;
  const picked=publicGame(catalogueEntry(gameDto(game)));
  assert(picked&&picked.playPath===active);
  openDetails(picked,$('#opener'));
  assert(sheet().open);
  assert.equal($('.restored-sheet-title').textContent,game.name.trim());
  const b=$('.restored-sheet-play');
  assert.equal(b.textContent,'Play Now');
  assert.equal(b.form.getAttribute('action'),active);
  assert.equal(!!$('dialog [role=note]'),game.game_id==='69877');
  b.click();b.click();
  assert(b.disabled&&b.textContent==='Play Now'&&!$('.sw-play-progress'));
  await new Promise(done=>setImmediate(done));
  seen.add(active);assert.equal(calls,seen.size);assert.equal(routed,calls);
  w.dispatchEvent(new w.Event('pagehide'));assert(!sheet().open);
 }
 assert.equal(seen.size,games.length);
 console.log('Simulated catalogue Play Now', {cards:seen.size,taps:2*seen.size,calls,routed});
}
w.close();
console.log({widthCases:8,day:vals.length,month:10,history,doubleTapPosts:1,afterManualRetry:launches,result:'PASS'});
