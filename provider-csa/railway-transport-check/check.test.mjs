import assert from 'node:assert/strict';
import test from 'node:test';
import {createHmac} from 'node:crypto';
import {checkTransport} from './check.mjs';
test('one account read and one empty validation request use the original HMAC wire without identities or retries',async()=>{
 const calls=[],logs=[],env={CSA_KEY_ID:'private-fixture-key',CSA_SECRET:'private-fixture-secret'};
 await checkTransport({env,now:()=>1796766000000,log:r=>logs.push(r),fetcher:async(url,init)=>{calls.push({url,...init});return Response.json({error:'INVALID_REQUEST',phone:'private-fixture-phone',launch_url:'private-fixture-url'},{status:400});}});
 assert.deepEqual(calls.map(c=>[c.method,c.url,c.body]),[['GET','https://api.casinosoftwareaggregator.com/v1/account',undefined],['POST','https://api.casinosoftwareaggregator.com/v1/sessions','{}']]);
 for(const c of calls){const signature=createHmac('sha256',env.CSA_SECRET).update(['1796766000',c.method,new URL(c.url).pathname,c.body||''].join('\n')).digest('hex');assert.equal(c.headers['X-Signature'],signature);assert.equal(c.redirect,'error');}
 assert.equal(logs[1].providerCode,'INVALID_REQUEST');assert.doesNotMatch(JSON.stringify(logs),/private-fixture|launch_url|phone|Signature|Key-Id/);
});
test('unstructured failures and unexpected successes never expose response content',async()=>{
 for(const response of [()=>new Response('private-fixture',{status:502,headers:{'content-type':'text/plain'}}),()=>Response.json({launch_url:'private-fixture-url',balance:987654})]){
  const logs=[];let calls=0;await checkTransport({env:{CSA_KEY_ID:'x',CSA_SECRET:'y'},fetcher:async()=>{calls++;return response();},log:r=>logs.push(r)});assert.equal(calls,2);assert.doesNotMatch(JSON.stringify(logs),/private-fixture|987654|launch_url|balance/);
 }
});
