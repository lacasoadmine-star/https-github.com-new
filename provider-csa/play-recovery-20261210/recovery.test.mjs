import test from'node:test';import assert from'node:assert/strict';import{readFileSync,readdirSync}from'node:fs';import{resolve,dirname}from'node:path';import{fileURLToPath}from'node:url';
import{installLaunchRecovery,createLaunchNotice,validLaunchNotice,installLaunchNotice}from'../releases/play-recovery-20261210/launch-recovery.mjs';
const env={PORTAL:'player',REQUEST_GUARD_SECRET:'isolated-notice-key-at-least-32-bytes'},login='sw_session='+'a'.repeat(64),origin='https://superwinn.net',fixed=1796868000000;
const req=(path='/games/csa_fixture',more={})=>new Request(origin+path,{method:'POST',headers:{origin,accept:'text/html',cookie:login,'content-type':'application/x-www-form-urlencoded',...more},body:'mode=real'});
const failure=()=>new Response('<!doctype html><html><head><title>Superwinnbet games</title></head><body><h1>Game unavailable</h1><p>The game could not connect.</p></body></html>',{status:502,headers:{'content-type':'text/html; charset=utf-8','cache-control':'no-store'}});
test('only an actual failed game document returns to the original Games with a Player/origin-bound short notice',async()=>{
 let calls=0;const logs=[],original={fetch:async request=>{calls++;return new URL(request.url).pathname==='/'?new Response('<html><head></head><body><main class="player-main"><h1>Original Games</h1></main></body></html>',{headers:{'content-type':'text/html'}}):failure();}};
 const app=installLaunchRecovery(original,{now:()=>fixed,log:r=>logs.push(r)}),response=await app.fetch(req(),env,{});
 assert.equal(response.status,303);assert.equal(response.headers.get('location'),origin+'/?view=games');assert.equal(await response.text(),'');assert.equal(calls,1);assert.equal(logs.length,1);assert.deepEqual(logs[0],{event:'csa_failed_game_document_recovered',route:'game-post',status:502,providerRetry:false});
 const notice=response.headers.get('set-cookie');assert.match(notice,/Secure; HttpOnly; SameSite=Lax/);assert.match(notice,/Max-Age=60/);assert.doesNotMatch(notice,/a{64}|fixture|play\/|player_id/);
 const cookie=login+'; '+notice.split(';')[0],lobby=await app.fetch(new Request(origin+'/?view=games',{headers:{cookie,accept:'text/html'}}),env,{});
 assert.equal(lobby.status,200);const body=await lobby.text();assert.equal(body.match(/data-sw-launch-notice="1"/g).length,1);assert.match(body,/<h1>Original Games<\/h1>/);assert.match(lobby.headers.get('set-cookie'),/Max-Age=0/);assert.equal(calls,2);
 const ordinary=await app.fetch(new Request(origin+'/?view=games',{headers:{cookie:login,accept:'text/html'}}),env,{});assert.doesNotMatch(await ordinary.text(),/data-sw-launch-notice/);
});
test('notice verification refuses tampering, changed Player/origin, stale expiry and missing keys',async()=>{
 const cookie=(await createLaunchNotice(req(),env,502,fixed)).split(';')[0];
 const get=(cookieHeader=cookie+'; '+login,url=origin+'/')=>new Request(url,{headers:{cookie:cookieHeader}});
 assert.equal(await validLaunchNotice(get(),env,fixed+59999),true);assert.equal(await validLaunchNotice(get(),env,fixed+60000),false);
 assert.equal(await validLaunchNotice(get(cookie+'; sw_session='+'b'.repeat(64)),env,fixed),false);
 assert.equal(await validLaunchNotice(get(undefined,'https://another.superwinn.net/'),env,fixed),false);
 assert.equal(await validLaunchNotice(get(cookie.replace('.502.','.503.')+'; '+login),env,fixed),false);
 assert.equal(await validLaunchNotice(get(),{},fixed),false);
 assert.equal(await createLaunchNotice(new Request(origin+'/'),env,502,fixed),null);
});
test('notice clearing preserves the original Login, presence and game-receipt cookies exactly',async()=>{
 const originalCookies=['sw_session='+'a'.repeat(64)+'; Path=/; HttpOnly; Secure; SameSite=Lax','sw_presence=renewed-original; Path=/; Secure; SameSite=Lax','sw_play_resume_v1=original-private-receipt; Path=/; HttpOnly; Secure; SameSite=Lax'];
 const headers=new Headers({'content-type':'text/html'});for(const value of originalCookies)headers.append('set-cookie',value);
 const retained={fetch:async()=>new Response('<html><head></head><body><main class="player-main"></main></body></html>',{headers})};
 const notice=(await createLaunchNotice(req(),env,502,fixed)).split(';')[0],request=new Request(origin+'/?view=games',{headers:{cookie:login+'; '+notice,accept:'text/html'}});
 const response=await installLaunchRecovery(retained,{now:()=>fixed}).fetch(request,env,{}),all=response.headers.getSetCookie();
 assert.deepEqual(all.slice(0,3),originalCookies);assert.equal(all.length,4);assert.match(all[3],/^__Host-sw_play_launch_notice=; Max-Age=0;/);
});
test('API/JSON, foreign-origin form, non-document fetches and unrelated errors retain the exact original Response',async()=>{
 for(const [request,response]of[
  [req('/api/csa/launch'),failure()],
  [req('/games/csa_fixture',{accept:'application/json'}),failure()],
  [req('/games/csa_fixture',{origin:'https://foreign.test'}),failure()],
  [req('/games/csa_fixture',{'sec-fetch-mode':'navigate','sec-fetch-dest':'iframe'}),failure()],
  [req('/games/csa_fixture',{'sec-fetch-mode':'cors','sec-fetch-dest':'empty'}),failure()],
  [req('/games/csa_fixture',{'sec-fetch-mode':'cors'}),failure()],
  [req('/games/csa_fixture',{'sec-fetch-mode':'cors','x-requested-with':'XMLHttpRequest'}),failure()],
  [req('/games/csa_fixture',{purpose:'prefetch'}),failure()],
  [req(),Response.json({error:'PROVIDER_GATEWAY_UNAVAILABLE'},{status:502})],
  [req(),new Response('<h1>Other backend error</h1>',{status:502,headers:{'content-type':'text/html'}})],
  [req(),new Response('<h1>Game connection paused</h1><button>Resume game</button>',{status:410,headers:{'content-type':'text/html'}})],
  [req(),new Response('<iframe src="https://provider.test/real"></iframe>',{headers:{'content-type':'text/html'}})]
 ])assert.equal(await installLaunchRecovery({fetch:async()=>response}).fetch(request,env,{}),response);
 const agentResponse=failure();assert.equal(await installLaunchRecovery({fetch:async()=>agentResponse}).fetch(req(),{...env,PORTAL:'agent'},{}),agentResponse);
});
test('legacy GET white failure recovers without a new launch; the original receipt and expired-grant documents stay authoritative',async()=>{
 const app=installLaunchRecovery({fetch:async()=>failure()},{now:()=>fixed,log:()=>{}});
 const result=await app.fetch(new Request(origin+'/games/csa_fixture?launch=11111111-1111-4111-8111-111111111111',{headers:{accept:'text/html',cookie:login}}),env,{});
 assert.equal(result.status,303);assert.equal(result.headers.get('location'),origin+'/?view=games');
});
test('notice is in the original page flow, dismissible, and makes no launch, wallet, navigation or fetch request',async()=>{
 const {JSDOM}=await import(process.env.AGENT_JSDOM||'jsdom');
 for(const width of[320,390,1280]){
  const dom=new JSDOM('<html><head><script data-sw-launch-notice="1"></script></head><body><div id="root"><main class="player-main"><button id="play">Original Play</button></main></div></body></html>',{url:origin+'/?view=games',runScripts:'outside-only'});
  Object.defineProperty(dom.window,'innerWidth',{value:width});let calls=0;dom.window.fetch=()=>{calls++;throw Error('UNEXPECTED_NETWORK');};
  dom.window.eval('('+installLaunchNotice.toString()+')()');dom.window.eval('('+installLaunchNotice.toString()+')()');
  const notes=dom.window.document.querySelectorAll('[data-sw-launch-notice="1"]');assert.equal(notes.length,2);const note=dom.window.document.querySelector('section[data-sw-launch-notice="1"]');assert.equal(note.parentElement.className,'player-main');assert.equal(note.style.position,'');assert.equal(note.querySelectorAll('iframe,dialog,form').length,0);assert.equal(dom.window.document.querySelector('#root').querySelectorAll('main').length,1);assert.equal(dom.window.document.querySelector('#play').textContent,'Original Play');assert.match(note.textContent,/game could not open/);note.querySelector('button').click();assert.equal(dom.window.document.querySelector('section[data-sw-launch-notice="1"]'),null);assert.equal(calls,0);dom.window.close();
 }
});
