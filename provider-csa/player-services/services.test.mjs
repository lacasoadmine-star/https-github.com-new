import test from 'node:test';
import assert from 'node:assert/strict';
import {installPlayerServices as installClient,money} from './client.mjs';
import {installPlayerServices} from './wrapper.mjs';
import {servicesCss} from './style.mjs';
import {SERVICES_REVISION} from './client.mjs';
const {JSDOM}=await import(process.env.AGENT_JSDOM||'jsdom');
test('reference taps reuse one passive cashback bar and open support without extra wallet tabs',async()=>{
 const dom=new JSDOM('<body><div class="app player"><div class="cashback">ETB · Superwin</div><header class="player-header"><button>Login</button></header><a class="csa-home-telegram">Telegram</a><section class="csa-home-wallet"><button>Deposit</button><button>Withdraw</button></section><nav class="bottom-nav"><button>Deposit</button></nav><footer class="player-support"><a href="https://t.me/SuperWinnerSupport">Support</a></footer></div></body>',{url:'https://superwinn.net/?view=home',pretendToBeVisual:true});
 const w=dom.window,d=w.document;w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};w.HTMLDialogElement.prototype.close=function(){this.open=false;};
 let writes=0,depositNavigation=0,withdrawNavigation=0;d.querySelector('.bottom-nav button').onclick=()=>{depositNavigation++;w.setTimeout(()=>{const page=d.createElement('div');page.className='payment-page';const choice=d.createElement('button');choice.className='payment-choice withdrawal';choice.textContent='Withdrawal';choice.onclick=()=>withdrawNavigation++;page.append(choice);d.body.append(page);},10);};
 const service=installClient({doc:d,win:w,fetcher:async(path,options)=>{writes++;assert.equal(options.method,'POST');assert.equal(path,'https://superwinn.net/telegram/answer');assert.equal(options.credentials,'omit');assert.equal(JSON.parse(options.body).language,'so');return Response.json({answer:'Open https://superwinn.net/?view=games for Games.'});}});
 assert.equal(d.querySelectorAll('.cashback').length,1);assert.equal(d.querySelector('#sw-daily-cashback').hidden,true);assert.equal(d.querySelector('.cashback').getAttribute('aria-label'),'5% daily cashback');assert.equal(d.querySelector('.cashback').style.getPropertyPriority('font-size'),'important');d.querySelector('.cashback').click();assert.equal(d.querySelector('dialog'),null);
 service.open('support');assert.equal(d.querySelectorAll('.sw-services-tabs').length,0);assert.equal(d.querySelectorAll('[data-section]').length,0);assert.doesNotMatch(d.body.textContent,/Agent cashback|Admin approval|eligible agents/);
 assert.deepEqual([...d.querySelector('.sw-services-quick').children].map(n=>n.textContent),['Telegram Support','Deposit','Withdraw','Forgot password']);
 [...d.querySelectorAll('.sw-support-languages button')].find(n=>n.textContent==='Soomaali').click();assert.equal(writes,0);
 d.querySelector('textarea').value='Sideen u furaa games?';d.querySelector('form').dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));await new Promise(resolve=>setTimeout(resolve,20));assert.equal(writes,1);assert.equal(d.querySelector('.sw-services-answer a').getAttribute('href'),'/?view=games');
 service.close();const launcher=d.querySelector('#sw-support-launcher-r5');let focusOptions,focusCalls=0;launcher.focus=options=>{focusOptions=options;focusCalls++;};service.open('support',launcher);assert.match(d.querySelector('dialog').textContent,/Sideen u furaa games/);service.close();assert.deepEqual(focusOptions,{preventScroll:true});service.close();assert.equal(focusCalls,1);service.open('support',launcher);d.querySelector('.sw-quick-password').click();assert.equal(d.querySelector('.sw-services-answer a[href="https://t.me/SuperWinnerSupport"]').textContent,'Contact support');assert.equal(writes,1);
 d.querySelector('.sw-quick-withdraw').click();await new Promise(resolve=>setTimeout(resolve,100));assert.equal(depositNavigation,1);assert.equal(withdrawNavigation,1);assert.equal(d.querySelector('dialog'),null);assert.equal(writes,1);
 assert.equal(d.querySelector('.csa-home-telegram').href,'https://t.me/SuperwinSupport_bot');assert.equal(d.querySelectorAll('.sw-support-footer').length,1);
 assert.deepEqual([...d.querySelectorAll('.sw-telegram-chips span')].map(n=>n.textContent),['Deposit','Password','Bonuses','Promos']);
 assert.equal(d.querySelectorAll('link[rel="canonical"]').length,1);assert.equal(d.querySelector('meta[property="og:site_name"]').content,'Superwin');assert.equal(JSON.parse(d.querySelector('script[type="application/ld+json"]').textContent).name,'Superwin');
 assert.ok(!servicesCss.includes('restored-catalog-grid'));assert.ok(!servicesCss.includes('.csa-catalogue{display:block'));assert.match(servicesCss,/\.csa-catalogue\{display:none!important/);assert.match(servicesCss,/height:100dvh/);assert.equal(money('90071992547409931'),'900,719,925,474,099.31 ETB');
 service.dispose();w.close();
});
test('wrapper preserves games, financial APIs, Agent HTML, sessions and private HTML caching',async()=>{
 for(const path of ['/api/transfer','/api/csa/activity','/api/csa/session','/games/csa_58059','/wallet/callback']){
  const response=new Response('original'),request=new Request('https://superwinn.net'+path,{method:'POST',body:'original'});const previous={fetch:async r=>{assert.equal(r,request);return response;}};assert.equal(await installPlayerServices(previous,'client').fetch(request,{},{}),response);
 }
 const response=await installPlayerServices({fetch:async()=>new Response('export const original=true;')},'client').fetch(new Request('https://superwinn.net/csa-assets-r3/dashboard-r3.mjs'),{},{});assert.equal(await response.text(),'export const original=true;');
 for(const portal of ['player','agent']){
  const script=portal==='player'?'/zplay-player-20261119-play-now-r1/player-app.mjs':'/assets/agent-reference-v2134.js';const html='<html><head><title>Superwin</title><script src="'+script+'"></script></head><body><div id="root"></div></body></html>';
  const result=await installPlayerServices({fetch:async()=>new Response(html,{headers:{'content-type':'text/html','content-security-policy':"script-src 'self'",'set-cookie':'original','cache-control':'private, no-store'}})},'client').fetch(new Request('https://superwinn.net/_csa/presentation?path=/',{method:'POST',body:html}),{},{});
  assert.equal(result.headers.get('set-cookie'),'original');assert.equal(result.headers.get('content-security-policy'),"script-src 'self'");assert.equal(result.headers.get('cache-control'),'private, no-store');const body=await result.text();if(portal==='player'){assert.match(body,/player-services.mjs/);assert.ok(body.includes('?v='+SERVICES_REVISION));assert.equal(result.headers.get('x-superwin-services'),SERVICES_REVISION);assert.ok(body.includes('"@type":"WebSite","name":"Superwin"'));assert.equal(body.match(/rel="canonical"/g).length,1);}else assert.equal(body,html);
 }
});
test('explicit Telegram withdrawal link follows the native control once without submitting money',async()=>{
 const dom=new JSDOM('<body><div class="app player"><header class="player-header"></header><nav class="bottom-nav"><button>Deposit</button></nav></div></body>',{url:'https://superwinn.net/?view=deposit&payment=withdraw',pretendToBeVisual:true});
 const w=dom.window,d=w.document;let navigation=0,withdrawal=0;d.querySelector('.bottom-nav button').onclick=()=>{navigation++;w.setTimeout(()=>{const page=d.createElement('div');page.className='payment-page';const button=d.createElement('button');button.className='payment-choice withdrawal';button.textContent='Withdrawal';button.onclick=()=>withdrawal++;page.append(button);d.body.append(page);},10);};
 const client=installClient({doc:d,win:w,fetcher:()=>{throw Error('A navigation must not write to an API.');}});await new Promise(resolve=>setTimeout(resolve,120));d.body.append(d.createElement('span'));await new Promise(resolve=>setTimeout(resolve,30));assert.equal(navigation,1);assert.equal(withdrawal,1);client.dispose();w.close();
});
