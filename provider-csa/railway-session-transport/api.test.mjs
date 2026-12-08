import assert from 'node:assert/strict';
import test from 'node:test';
import {createHmac} from 'node:crypto';
import {providerRequest,ProviderError} from '../releases/play-railway-20261209/api.mjs';
const env={CSA_KEY_ID:'isolated-key',CSA_SECRET:'isolated-secret',CSA_WALLET_ORIGIN:'https://superwin-csa-wallet-runtime-staging.up.railway.app'};
test('only real session POSTs use the original wallet route, with the unchanged provider body/HMAC and a separate transport proof',async()=>{
 const calls=[],now=1796766000000,payload={game_id:'58059',player_id:'isolated-player',currency:'ETB'};
 const run=(method,path,body)=>providerRequest(env,method,path,body,{now,fetcher:async(url,init)=>{calls.push({url,...init});return Response.json({kept:true});}});
 await run('GET','/v1/account');await run('POST','/v1/sessions',payload);
 assert.equal(calls[0].url,'https://api.casinosoftwareaggregator.com/v1/account');assert.equal(calls[0].headers['X-Superwin-Transport-Signature'],undefined);
 const call=calls[1];assert.equal(call.url,env.CSA_WALLET_ORIGIN+'/api/csa/play-session');assert.equal(call.body,JSON.stringify(payload));
 const timestamp=String(now/1000),sig=createHmac('sha256',env.CSA_SECRET).update([timestamp,'POST','/v1/sessions',call.body].join('\n')).digest('hex');
 assert.equal(call.headers['X-Signature'],sig);assert.equal(call.headers['X-Superwin-Transport-Signature'],createHmac('sha256',env.CSA_SECRET).update([timestamp,'POST','/internal/csa/sessions',sig+'\n'+call.body].join('\n')).digest('hex'));assert.equal(call.headers.cookie,undefined);assert.equal(call.redirect,'error');
});
test('a misconfigured destination is refused before credentials leave, and an uncertain relay failure does not fall back or retry',async t=>{
 t.mock.method(console,'warn',()=>{});let calls=0;const fetcher=async()=>{calls++;throw Error('ambiguous connection');};
 await assert.rejects(providerRequest({...env,CSA_WALLET_ORIGIN:'https://foreign.test'},'POST','/v1/sessions',{}, {fetcher}),error=>error instanceof ProviderError&&error.status===503);assert.equal(calls,0);
 await assert.rejects(providerRequest(env,'POST','/v1/sessions',{}, {fetcher}),error=>error instanceof ProviderError&&error.code==='PROVIDER_CONNECTION_UNAVAILABLE');assert.equal(calls,1);
});
