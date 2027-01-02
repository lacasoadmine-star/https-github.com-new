// Run with Node 24 and jsdom. No browser, network or wallet requests.
import {JSDOM} from 'jsdom';
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {readFileSync} from 'node:fs';
import {games,revision} from './games.mjs';
const root=resolve(process.argv[2]);
const {assets}=await import(root+'/assets.mjs');
const {videoAssets}=await import(root+'/video-assets.mjs');
const {installCsa}=await import(root+'/worker.mjs');
const ui=games(assets,videoAssets(assets));
const origin='https://superwinn.net';
const worker=installCsa({fetch:()=>{throw Error('Unexpected request')}});
for(const [name,body] of Object.entries(ui)){
 const r=await worker.fetch(new Request(origin+'/csa-assets-r3/'+name+'?v='+revision),{PORTAL:'player'},{});
 assert.equal(r.status,200);assert.equal(await r.text(),body);
 for(const dep of Object.keys(ui)){
  if(body.includes('/'+dep+'?v='))assert(body.includes('/'+dep+'?v='+revision));
 }
}
const old=await worker.fetch(new Request(origin+'/csa-assets-r3/preferences.mjs?v=tap-sheet-20261225-r2'),{PORTAL:'player'},{});
assert.equal(await old.text(),assets['preferences.mjs'].body);
const w=new JSDOM('<!doctype html><body><dialog open></dialog></body>',{url:origin+'/?view=games'}).window;
const visits=[],queue=[];
Object.assign(globalThis,{window:w,document:w.document,sessionStorage:w.sessionStorage,location:{href:w.location.href,origin,assign:p=>visits.push(p)},
 fetch:(path,options)=>new Promise(resolve=>queue.push({path,options,resolve}))});
const mod=await import('data:text/javascript;base64,'+Buffer.from(ui['preferences.mjs']).toString('base64'));
const a='/games/csa_x3a863ddaa2b18a9',b='/games/csa_xb743672a2c6c96c';
const sheet=document.querySelector('dialog');
const turn=()=>new Promise(done=>setImmediate(done));
function select(p){
 const form=mod.createPlayForm(p,'Play Now');
 sheet.replaceChildren(form);sheet.open=true;
 const button=form.querySelector('button');
 button.click();button.click();assert(button.disabled);
 return button;
}
function take(p){
 const r=queue.shift();assert.equal(r.path,p);
 assert.equal(r.options.body,'mode=real');assert.equal(r.options.redirect,'error');
 assert.equal(r.options.method,'POST');assert.equal(r.options.credentials,'same-origin');
 assert.equal(queue.length,0);
 return r;
}
const done=p=>Response.json({requested_path:p,path:p});
const login=p=>Response.json({login_url:'/?view=games&return_to='+encodeURIComponent(p)},{status:401});
function back(){
 w.dispatchEvent(new w.Event('pagehide'));
 w.dispatchEvent(new w.PageTransitionEvent('pageshow',{persisted:true}));
 visits.length=0;sheet.open=false;
}
assert.equal(queue.length,0);
for(const response of [done(a),login(a),Response.json({html:'<!doctype html>STALE'})]){
 select(a);const first=take(a);
 sheet.open=false;select(b);const second=take(b);
 assert(first.options.signal.aborted);
 // Even if the previous transport completes after the browser abort.
 first.resolve(response);await turn();
 assert.deepEqual(visits,[]);assert(!mod.pendingPlay(a));
 second.resolve(done(b));await turn();assert.deepEqual(visits,[b]);back();
}
select(a);const late=take(a);sheet.open=false;
late.resolve(login(a));await turn();assert.equal(visits.length,0);assert(!mod.pendingPlay(a));
select(a);const retry=take(a);
w.dispatchEvent(new w.PageTransitionEvent('pageshow',{persisted:false}));
assert(sheet.querySelector('button').disabled);
retry.resolve(done(a));await turn();assert.deepEqual(visits,[a]);back();
select(b);const same=take(b);sheet.open=false;select(b);
assert.equal(queue.length,0);same.resolve(done(b));await turn();assert.deepEqual(visits,[b]);back();
select(a);const delayed=take(a);back();
select(b);take(b).resolve(login(b));await turn();
assert(mod.pendingPlay(b));delayed.resolve(done(a));await turn();
assert(mod.pendingPlay(b));assert.equal(visits.length,1);
assert.equal(new URL(visits[0]).searchParams.get('return_to'),b);back();
for(const bad of [Response.json({requested_path:a,path:b}),Response.json({requested_path:b,path:a}),login(b),
 Response.json({login_url:'https://example.invalid/?return_to='+encodeURIComponent(a)},{status:401}),
 Response.json({error:'WALLET_CONNECTION_PENDING'},{status:503})]){
 const button=select(a);take(a).resolve(bad);await turn();
 assert(!button.disabled);assert.deepEqual(visits,[]);assert(!mod.pendingPlay(a));back();
}
const hints=[...document.querySelectorAll('link')];
assert.equal(hints.filter(n=>n.rel==='preconnect').length,1);
const prefetched=hints.filter(n=>n.rel==='prefetch');assert.equal(prefetched.length,4);
const shell=readFileSync(root+'/play-shell.mjs','utf8');
for(const n of prefetched){
 const u=new URL(n.href);assert.equal(u.origin,origin);assert.ok(u.pathname.startsWith('/csa-assets-r3/'));
 assert(shell.includes(u.pathname+u.search));
}
assert.equal(queue.length,0);w.close();
console.log('PASS versioned imports, old assets, exact route, late/closed/switch/duplicate Play, login, back, failed request, warm hints');
