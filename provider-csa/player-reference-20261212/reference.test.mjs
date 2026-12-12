import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {normalizeIdentityHead} from './seo/identity.mjs';
const require=createRequire(import.meta.url);
const {JSDOM}=require(process.env.AGENT_JSDOM||'jsdom');
const source=await readFile(new URL('./play-form.mjs',import.meta.url),'utf8');
function fixture(){
 const dom=new JSDOM('<!doctype html><html><head></head><body></body></html>',{url:'https://superwinn.net/',runScripts:'outside-only'});
 dom.window.eval(source.replace('export function createPlayForm','function createPlayForm')+'\nwindow.createPlayForm=createPlayForm;');
 const form=dom.window.createPlayForm('/games/csa_58874');dom.window.document.body.append(form);return{dom,win:dom.window,form};
}
test('one native ETB form submits the original route even before any click handler',()=>{
 const {win,form}=fixture();assert.equal(form.method,'post');assert.equal(form.action,'https://superwinn.net/games/csa_58874');
 assert.deepEqual([...new win.FormData(form)],[['mode','real']]);assert.equal(form.querySelectorAll('button').length,1);win.close();
});
test('a rapid repeat submit is suppressed while the successful hidden mode is retained',()=>{
 const{win,form}=fixture();const first=new win.SubmitEvent('submit',{cancelable:true,bubbles:true});
 assert.equal(form.dispatchEvent(first),true);assert.equal(form.querySelector('button').disabled,true);
 assert.deepEqual([...new win.FormData(form)],[['mode','real']]);
 assert.equal(form.dispatchEvent(new win.SubmitEvent('submit',{cancelable:true,bubbles:true})),false);
 assert.deepEqual(JSON.parse(win.sessionStorage.getItem('nextwin:pending-play:v1')),{path:'/games/csa_58874'});win.close();
});
test('Back and a restored document accept the next intended Play without resetting preferences',()=>{
 const{win,form}=fixture();win.localStorage.setItem('favorites','csa_58874');form.dispatchEvent(new win.SubmitEvent('submit',{cancelable:true}));
 win.dispatchEvent(new win.PageTransitionEvent('pageshow',{persisted:true}));
 assert.equal(form.querySelector('button').disabled,false);assert.equal(form.querySelector('button').hasAttribute('aria-busy'),false);
 assert.equal(form.dispatchEvent(new win.SubmitEvent('submit',{cancelable:true})),true);assert.equal(win.localStorage.getItem('favorites'),'csa_58874');win.close();
});
test('public form paths cannot select an external origin or carry a launch token',()=>{
 const {win}=fixture();for(const path of ['https://example.com/games/csa_1','/games/csa_1?launch=x','/api/csa/wallet','//example.com','/games/csa_a/'])assert.throws(()=>win.createPlayForm(path));win.close();
});
test('cancelled submissions do not make the Play button permanently busy',()=>{
 const{win,form}=fixture();const e=new win.SubmitEvent('submit',{cancelable:true});e.preventDefault();form.dispatchEvent(e);
 assert.equal(form.querySelector('button').disabled,false);win.close();
});
test('one exact Superwin title, canonical and WebSite schema replace conflicting names',()=>{
 const extra='<meta name="description" content="Superwin"><link rel="canonical" href="https://superwinn.net/"><meta property="og:site_name" content="Superwin"><script type="application/ld+json">{"@context":"https://schema.org","@type":"WebSite","name":"Superwin","url":"https://superwinn.net/"}</script>';
 const html='<html><head><title>Superwinnbet</title><meta name="description" content="old"><link rel="canonical" href="https://nextwin.superwinn.net/"><meta name="description" content="old two"><script src="/seo-title.js"></script><script type="application/ld+json">{"@type":"WebSite","name":"Zplay"}</script><script src="/original-app.mjs"></script></head><body>Original Player</body></html>';
 const result=normalizeIdentityHead(html,{title:'Superwin',extra}),dom=new JSDOM(result),doc=dom.window.document;
 assert.equal(doc.title,'Superwin');assert.equal(doc.querySelectorAll('title').length,1);assert.equal(doc.querySelectorAll('meta[name=description]').length,1);
 assert.equal(doc.querySelectorAll('link[rel=canonical]').length,1);assert.equal(doc.querySelector('link[rel=canonical]').href,'https://superwinn.net/');
 assert.equal(doc.querySelectorAll('script[type="application/ld+json"]').length,1);assert.equal(doc.querySelectorAll('script[src="/seo-title.js"]').length,0);
 assert.ok(doc.querySelector('script[src="/original-app.mjs"]'));assert.equal(doc.body.textContent,'Original Player');dom.window.close();
});
test('release retains provider routing, wallet, identity, contacts and all durable code byte for byte',async()=>{
 const manifest=JSON.parse(await readFile(process.env.SW_REFERENCE_BUILD+'/manifest.json','utf8'));
 assert.equal(manifest.moduleCount,45);assert.equal(manifest.retained,38);
 assert.deepEqual(manifest.changed.sort(),['assets.mjs','dashboard-patch.mjs','launch-retry.mjs','play-shell.mjs','video-navigation-20261211/client.mjs','video-navigation-20261211/wrapper.mjs','worker.mjs']);
});
test('native Play remembers the original search, studio and loaded rows for Back',async()=>{
 const {win,form}=fixture();
 win.document.body.dataset.portalView='games';
 const root=win.document.createElement('section');root.id='zplay-live-catalog';
 root.innerHTML='<input type="search" value="Habesha"><button data-csa-view="all" aria-selected="true"></button><button data-catalog-filter="all" aria-pressed="true"></button><button data-csa-studio="smartsoft" aria-pressed="true"></button><div data-csa-grid data-csa-loaded="48"></div>';
 win.document.body.prepend(root);
 const navigation=await readFile(process.env.SW_REFERENCE_BUILD+'/video-navigation-20261211/client.mjs','utf8');
 win.eval(navigation.replace('export function installVideoNavigation','function installVideoNavigation')+'\nwindow.navigationFixture=installVideoNavigation();');
 form.dispatchEvent(new win.SubmitEvent('submit',{bubbles:true,cancelable:true}));
 const saved=JSON.parse(win.sessionStorage.getItem('superwin:lobby-return:v1'));
 assert.equal(saved.state.lobby.query,'Habesha');assert.equal(saved.state.lobby.studio,'smartsoft');assert.equal(saved.state.lobby.loaded,48);
 win.navigationFixture.dispose();win.close();
});
test('a Back navigation restored through a new document keeps the remembered lobby state',async()=>{
 const{win}=fixture();win.requestAnimationFrame=callback=>win.setTimeout(callback,0);win.scrollTo=()=>{};
 win.document.body.dataset.portalView='games';const root=win.document.createElement('section');root.id='zplay-live-catalog';
 root.innerHTML='<input type="search" value=""><button data-csa-view="all" aria-selected="true"></button><button data-catalog-filter="all" aria-pressed="true"></button><button data-csa-studio="smartsoft" aria-pressed="true"></button><div data-csa-grid data-csa-loaded="48"></div>';
 win.document.body.prepend(root);const nav=win.document.createElement('nav');nav.className='bottom-nav';nav.innerHTML='<button type="button">GAMES</button>';win.document.body.append(nav);
 win.history.replaceState({swVideoNavigation:{version:1,view:'games',x:0,y:30,lobby:{view:'all',filter:'all',studio:'smartsoft',query:'Habesha',loaded:48,category:'all'}}},'');
 const source=await readFile(process.env.SW_REFERENCE_BUILD+'/video-navigation-20261211/client.mjs','utf8');
 win.eval(source.replace('export function installVideoNavigation','function installVideoNavigation')+'\nwindow.navigationFixture=installVideoNavigation();');
 await new Promise(resolve=>win.setTimeout(resolve,20));assert.equal(root.querySelector('input').value,'Habesha');
 win.navigationFixture.dispose();win.close();
});
