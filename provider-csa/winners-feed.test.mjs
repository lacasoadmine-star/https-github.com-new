import test from 'node:test';import assert from 'node:assert/strict';import{createHmac}from'node:crypto';
import{readWinnerFeed}from'./wallet-backend.mjs';
test('read-only winner proof is bound to original server path and never sends a player cookie',async()=>{
 const env={CSA_SECRET:'fixture-secret',CSA_WALLET_ORIGIN:'https://wallet.test'},now=1800000000000;
 await readWinnerFeed(env,'day',{now,fetcher:async(request,options)=>{
  assert.equal(request.url,'https://wallet.test/api/csa/winners?period=day');assert.equal(request.method,'GET');assert.equal(request.headers.has('cookie'),false);assert.equal(options.redirect,'error');
  assert.equal(request.headers.get('x-sw-winners-proof'),createHmac('sha256',env.CSA_SECRET).update('superwin-public-winners-v1\n1800000000\nGET\n/api/csa/winners?period=day').digest('hex'));return Response.json({});
 }});
 await assert.rejects(readWinnerFeed(env,'year'),/WINNERS_NOT_CONFIGURED/);
});
