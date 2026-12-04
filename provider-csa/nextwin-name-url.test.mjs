import test from 'node:test';import assert from 'node:assert/strict';
import {brandHtml,brandAsset,installBrand,BRAND_SCRIPT_PATH}from'./nextwin-brand-20261204.mjs';
import {upstreamRequest,installAlias,ALIAS_ORIGIN,CANONICAL_ORIGIN}from'./nextwin-alias-20261204.mjs';
test('metadata uses exact requested brand names without replacing original game or account content',()=>{
 const original='<html><head><title>Nextwin</title></head><body>original ETB wallet</body></html>',result=brandHtml(original);
 assert.match(result,/<title>Nextwin.bet<\/title>/);assert.match(result,/original ETB wallet/);assert.match(result,/application-name/);assert.equal(brandHtml(result),result);
 assert.equal(brandAsset(new Request(ALIAS_ORIGIN+BRAND_SCRIPT_PATH)).headers.get('content-type'),'application/javascript; charset=utf-8');
});
test('existing APIs, cookies, provider outcomes and response statuses remain untouched',async()=>{
 const response=new Response('original signed callback',{status:200});let calls=0;
 const old={scheduled(){return 'retained';},fetch:async()=>{calls++;return response;}},app=installBrand(old);
 assert.equal(await app.fetch(new Request(CANONICAL_ORIGIN+'/api/csa/wallet',{method:'POST',body:'signed'}),{},{}),response);assert.equal(app.scheduled(),'retained');assert.equal(calls,1);
});
test('branded URL uses the same backend and exact cookie/body, normalizing only its own browser Origin',async()=>{
 const request=new Request(ALIAS_ORIGIN+'/api/login',{method:'POST',headers:{origin:ALIAS_ORIGIN,cookie:'sw_session=existing','content-type':'application/json'},body:'{"existing":"credentials"}'}),up=upstreamRequest(request);
 assert.equal(up.url,CANONICAL_ORIGIN+'/api/login');assert.equal(up.headers.get('origin'),CANONICAL_ORIGIN);assert.equal(up.headers.get('cookie'),'sw_session=existing');assert.equal(await up.text(),'{"existing":"credentials"}');
 const foreign=upstreamRequest(new Request(ALIAS_ORIGIN+'/api/login',{method:'POST',headers:{origin:'https://foreign.test'},body:'same'}));assert.equal(foreign.headers.get('origin'),'https://foreign.test');
});
test('English path serves original root without a new app, wallet or catalogue',async()=>{
 const up=upstreamRequest(new Request(ALIAS_ORIGIN+'/en/?view=games'));assert.equal(up.url,CANONICAL_ORIGIN+'/?view=games');
 assert.throws(()=>upstreamRequest(new Request('https://foreign.test/')));
 let calls=0;const player={async fetch(req){calls++;assert.equal(req.url,CANONICAL_ORIGIN+'/');return new Response('<html><head><title>Nextwin</title></head><body>same dashboard</body></html>',{headers:{'content-type':'text/html'}});}};
 const app=installAlias(),r=await app.fetch(new Request(ALIAS_ORIGIN+'/en/'),{PLAYER:player});assert.equal(r.status,200);assert.match(await r.text(),/Nextwin.bet/);assert.equal(calls,1);
 assert.equal((await app.fetch(new Request(ALIAS_ORIGIN+'/en/',{method:'POST'}),{PLAYER:player})).status,405);assert.equal(calls,1);
});
test('authentication errors and external provider redirects retain original behavior',async()=>{
 let response=new Response('not signed in',{status:401});const app=installAlias(),env={PLAYER:{fetch:async()=>response}};
 assert.equal((await app.fetch(new Request(ALIAS_ORIGIN+'/api/me'),env)).status,401);
 response=Response.redirect(CANONICAL_ORIGIN+'/?view=games',302);let r=await app.fetch(new Request(ALIAS_ORIGIN+'/back'),env);assert.equal(r.headers.get('location'),ALIAS_ORIGIN+'/?view=games');
 response=Response.redirect('https://api.casinosoftwareaggregator.com/native-session',303);r=await app.fetch(new Request(ALIAS_ORIGIN+'/games/csa_123'),env);assert.equal(r.headers.get('location'),'https://api.casinosoftwareaggregator.com/native-session');
});
