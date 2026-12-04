import test from 'node:test';import assert from 'node:assert/strict';
import {configureChecketRecipients}from'./payment-integration.mjs';
const key='chk_test',headers={'content-type':'application/json'};
test('account setup sends only server auth to the intended Check.et host and preserves both configured recipients',async()=>{
 const calls=[];const result=await configureChecketRecipients({CHECK_ET_API_KEY:key},{fetcher:async(url,init)=>{calls.push({url,init});return new Response(JSON.stringify({accounts:[{bank:'telebirr',account_number:'0999999138'},{bank:'cbebirr',account_number:'0986227776'}]}),{headers});}});
 assert.deepEqual(result,{configured:true,recipients_confirmed:true});assert.equal(calls.length,1);assert.equal(calls[0].url,'https://api.check.et/api/v1/accounts');assert.equal(calls[0].init.method,'GET');assert.equal(calls[0].init.headers.authorization,'Bearer '+key);
});
test('missing saved receivers are added without changing unrelated accounts',async()=>{
 const calls=[];await configureChecketRecipients({CHECK_ET_API_KEY:key},{fetcher:async(url,init)=>{calls.push(init);return new Response(JSON.stringify(init.method==='GET'?{accounts:[]}:{account:JSON.parse(init.body)}),{headers});}});
 assert.equal(calls.length,3);assert.equal(JSON.parse(calls[1].body).account_number,'251999999138');assert.equal(JSON.parse(calls[2].body).account_number,'251986227776');assert.equal(JSON.parse(calls[1].body).is_primary,false);
});
test('unauthorized key and inconsistent recipient setup never report readiness',async()=>{
 await assert.rejects(configureChecketRecipients({CHECK_ET_API_KEY:key},{fetcher:async()=>new Response('{}',{status:401,headers})}));
 await assert.rejects(configureChecketRecipients({CHECK_ET_API_KEY:key},{fetcher:async()=>new Response('{"accounts":null}',{headers})}));
});
