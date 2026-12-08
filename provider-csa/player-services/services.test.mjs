import test from 'node:test';
import assert from 'node:assert/strict';
import {installPlayerServices as installClient,money} from './client.mjs';
import {installPlayerServices} from './wrapper.mjs';
const {JSDOM}=await import(process.env.AGENT_JSDOM||'jsdom');
test('Player services keep staff cashback controls private and never write to wallet APIs',async()=>{
 const dom=new JSDOM('<body><main><header class="player-header"><button>Login</button></header><a class="csa-home-telegram">Telegram</a><section class="csa-home-wallet"><strong>Wallet</strong><button>Deposit</button><button>Withdraw</button></section></main><nav class="bottom-nav"><button>Deposit</button></nav></body>',{url:'https://superwinn.net/?view=home',pretendToBeVisual:true});
 const w=dom.window,d=w.document;w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};w.HTMLDialogElement.prototype.close=function(){this.open=false;};
 let writes=0,reads=0;const service=installClient({doc:d,win:w,fetcher:async(path,options)=>{if(options.method==='POST'){writes++;assert.equal(path,'https://superwinn.net/telegram/answer');return Response.json({answer:'Open your Player history.'});}reads++;assert.equal(path,'/api/csa/activity?period=day');return Response.json({currency:'ETB',moneyUnit:'MINOR',movements:[{id:'fixture-history',kind:'deposit',amount_minor:'123',created_at:'2026-12-08'}],cashback:[{day:"2026-12-07",status:"CREDITED",credited_minor:"500"}],cashbackTerms:"5% of eligible verified net losses."});}});
 service.open('support');assert.doesNotMatch(d.body.textContent,/eligible agents|Admin approval|Agent cashback/);assert.equal(d.querySelectorAll('[data-section=cashback]').length,1);assert.equal(reads,0);
 service.open('cashback');await new Promise(resolve=>setTimeout(resolve,20));assert.match(d.querySelector('dialog').textContent,/5.00 ETB/);assert.doesNotMatch(d.querySelector('dialog').textContent,/Agent|Admin/);
 service.open('transactions');await new Promise(resolve=>setTimeout(resolve,20));assert.match(d.querySelector('dialog').textContent,/1.23 ETB/);assert.match(d.querySelector('dialog').textContent,/fixture-history/);assert.equal(writes,0);
 service.open('support');d.querySelector('textarea').value='How do I open Games?';d.querySelector('form').dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));await new Promise(resolve=>setTimeout(resolve,20));assert.match(d.querySelector('.sw-services-answer').textContent,/Player history/);assert.equal(writes,1);
 assert.equal(d.querySelector('.csa-home-telegram').href,'https://t.me/SuperwinSupport_bot');assert.equal(money('90071992547409931'),'900,719,925,474,099.31 ETB');
 service.dispose();w.close();
});
test('wrapper leaves every game, API and financial response untouched',async()=>{
 for(const path of ['/api/transfer','/api/csa/activity','/api/csa/session','/games/csa_58059','/wallet/callback']){
  const response=new Response('original'),request=new Request('https://superwinn.net'+path,{method:'POST',body:'original'});const previous={fetch:async r=>{assert.equal(r,request);return response;}};assert.equal(await installPlayerServices(previous,'client').fetch(request,{},{}),response);
 }
 const response=await installPlayerServices({fetch:async()=>new Response('export const original=true;')},'client').fetch(new Request('https://superwinn.net/csa-assets-r3/dashboard-r3.mjs'),{},{});assert.match(await response.text(),/original=true;[\s\S]*installPlayerServices/);
 const html='<html><head><title>Superwin</title></head><body><div id="root"></div></body></html>';
 const result=await installPlayerServices({fetch:async()=>new Response(html,{headers:{'content-type':'text/html','content-security-policy':"script-src 'self'",'set-cookie':'original'}})},'client').fetch(new Request('https://superwinn.net/_csa/presentation?path=/',{method:'POST',body:html}),{},{});
 assert.equal(result.headers.get('set-cookie'),'original');assert.equal(result.headers.get('content-security-policy'),"script-src 'self'");assert.match(await result.text(),/player-services.mjs[\s\S]*<body><div id="root"><\/div><\/body>/);
});
