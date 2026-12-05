import test from'node:test';import assert from'node:assert/strict';
import{installStudioGames}from'./primary-wallet-wrapper.mjs';
import{OFFICIAL_CALLBACK_ACTIONS,OFFICIAL_CLIENT_PATHS}from'../server/route-contract.mjs';
import{callbackExempt}from'../security/gate.mjs';
import{walletBackend}from'../wallet-backend.mjs';
test('exact official callbacks delegate signed raw body, headers and Request without the bodyless native guard',async()=>{
 for(const path of[...Object.keys(OFFICIAL_CALLBACK_ACTIONS).filter(p=>!p.startsWith('/api/official/')),...OFFICIAL_CLIENT_PATHS]){
  let delegated;const request=new Request('https://play.superwinn.net'+path,{method:'POST',headers:{'x-csa-signature':'preserved','content-type':'application/json'},body:' { "raw": 1 }\n'});
  const app=installStudioGames({fetch(){throw Error('Original wallet must not process official callback');}});
  assert.equal(await(await app.fetch(request,{PORTAL:'player',STUDIO_GAMES:{fetch:r=>{delegated=r;return new Response('official');}}},{})).text(),'official');
  assert.equal(delegated,request);assert.equal(delegated.headers.get('x-csa-signature'),'preserved');assert.equal(await delegated.text(),' { "raw": 1 }\n');
 }
});
test('new official aliases and local/withdrawal routes reach the canonical server, preserve raw signatures and strip operator proofs',async()=>{
 for(const path of['/api/official/callback/debit','/api/local/spin','/api/withdrawals','/api/dashboard/overview?period=month','/operations']){
  const get=path.startsWith('/operations')||path.startsWith('/api/dashboard'),callback=path.includes('/official/');let forwarded;
  const app=installStudioGames({fetch(){throw Error('Native handler reached');}},{fetchBackend:async(url,init)=>{forwarded=new Request(url,init);return new Response(callback?'{}':get&&path==='/operations'?'<!doctype html>':'{}');}});
  const request=new Request('https://play.superwinn.net'+path,{method:get?'GET':'POST',headers:{origin:'https://play.superwinn.net',cookie:'sw_session=owner-fixture','x-operator-signature':'MUST_NOT_FORWARD','x-csa-signature':'RAW_SIGNATURE','content-type':'application/json'},body:get?undefined:' {"raw":1}\n'});
  assert.equal((await app.fetch(request,{PORTAL:'player',STUDIO_GAMES:{fetch:async()=>new Response(null,{status:204})}},{})).status,200);
  assert.equal(forwarded.url,'https://superwin-csa-wallet-runtime-staging.up.railway.app'+path);assert.equal(forwarded.headers.get('x-operator-signature'),null);assert.equal(forwarded.headers.get('x-csa-signature'),callback?'RAW_SIGNATURE':null);if(!get)assert.equal(await forwarded.text(),' {"raw":1}\n');
 }
});
test('only named callback POSTs are exempt from browser checks; backend still requires HMAC',()=>{
 for(const path of Object.keys(OFFICIAL_CALLBACK_ACTIONS)){assert(callbackExempt(path,'POST'));assert(!callbackExempt(path,'GET'));assert(!callbackExempt(path+'/extra','POST'));}
 for(const path of OFFICIAL_CLIENT_PATHS)assert(!callbackExempt(path,'POST'));
});
test('historical outcome endpoints cannot run any native fetch or provider callback',async()=>{
 const app=installStudioGames({fetch(){throw Error('Historical engine reached');}});
 for(const path of['/api/spin','/api/slots/spin','/api/slots/gamble','/api/remaining20/demo/1','/api/jetx/bet','/api/internal-games/play','/api/library/spin']){
  const r=await app.fetch(new Request('https://play.superwinn.net'+path,{method:'POST',body:'{}'}),{PORTAL:'player',STUDIO_GAMES:{fetch(){throw Error('Native engine reached');}}},{});assert.equal(r.status,410);
 }
});
test('wallet backend admits only exact shared routes and retains raw signed bytes',async()=>{
 for(const path of Object.keys(OFFICIAL_CALLBACK_ACTIONS)){
  const result=await walletBackend({CSA_WALLET_ORIGIN:'https://wallet.example'},path,{method:'POST',headers:{'x-csa-signature':'exact'},body:'raw'},async request=>{assert.equal(request.url,'https://wallet.example'+path);assert.equal(request.headers.get('x-csa-signature'),'exact');assert.equal(await request.text(),'raw');return new Response('ok');});assert.equal(await result.text(),'ok');
 }
 await assert.rejects(walletBackend({},'/api/wallet/callback/debit/extra'),/WALLET_PATH_NOT_ALLOWED/);
});
test('retired local-game documents lead to the original official lobby rather than executing local math',async()=>{
 const app=installStudioGames({fetch(){throw Error('Retired game renderer reached');}});
 const r=await app.fetch(new Request('https://play.superwinn.net/games/multi_hot_5_native'),{PORTAL:'player'},{});assert.equal(r.status,302);assert.equal(r.headers.get('location'),'https://play.superwinn.net/?view=games');
});
