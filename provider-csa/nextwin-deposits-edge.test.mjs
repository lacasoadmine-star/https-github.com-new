import test from 'node:test';import assert from 'node:assert/strict';import {depositRoute,installNextwin} from './nextwin-deposits-edge.mjs';
test('only explicit payment paths can reach the existing backend',()=>{
 assert.equal(depositRoute('/api/csa/deposits/intents'),'/api/deposits/intents');
 assert.equal(depositRoute('/api/csa/deposits/telegram/webhook'),'/api/deposits/telegram/webhook');
 for(const s of ['/api/csa/wallet','/api/csa/deposits/../../wallet','/api/csa/deposits/telegram/configure','/api/csa/deposits/intents/x/verify'])assert.equal(depositRoute(s),null);
});
test('original game and wallet response identities remain delegated',async()=>{
 const response=new Response('original',{status:200});let calls=0;
 const app=installNextwin({fetch:async()=>{calls++;return response;}},{guard:async()=>new Response(null,{status:204})});
 assert.equal(await app.fetch(new Request('https://example.test/api/csa/wallet'),{},{}),response);assert.equal(calls,1);
});
test('existing request gate remains authoritative and misconfigured backend fails closed',async()=>{
 const blocked=new Response('blocked',{status:403});const app=installNextwin({fetch:()=>{throw Error('unexpected');}},{guard:async()=>blocked});
 assert.equal(await app.fetch(new Request('https://example.test/api/csa/deposits/config'),{SECURITY_ENFORCE:'true'},{}),blocked);
 const safe=installNextwin({},{guard:async()=>new Response(null,{status:204})});
 assert.equal((await safe.fetch(new Request('https://example.test/api/csa/deposits/config'),{CSA_WALLET_ORIGIN:'https://evil.test'},{})).status,503);
});
test('root presentation gains owned title and immutable UI while keeping original HTML and CSP',async()=>{
 const app=installNextwin({fetch:async()=>new Response('<html><head><title>old</title></head><body>original wallet</body></html>',{headers:{'content-type':'text/html','content-security-policy':"default-src 'self'"}})},{guard:async()=>{}});
 const r=await app.fetch(new Request('https://example.test/_csa/presentation?path=/',{method:'POST',body:'source'}),{},{});
 const body=await r.text();assert.match(body,/<title>Nextwin.bet<\/title>/);assert.match(body,/original wallet/);assert.match(body,/nextwin-deposits-20261204.mjs/);assert.equal(r.headers.get('content-security-policy'),"default-src 'self'");
});
