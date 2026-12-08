import test from 'node:test';
import assert from 'node:assert/strict';
import {reportProviderFailure,networkFailureKind} from '../releases/play-diagnosed-20261208/provider-failure.mjs';
import {providerRequest as candidate,ProviderError as CandidateError} from '../releases/play-diagnosed-20261208/api.mjs';
import {providerRequest as original} from '../releases/play-restored-20261207/api.mjs';
const privateFixture='DO_NOT_LOG_PRIVATE_SESSION_OR_CONTACT';
async function record(body,{type='text/html',status=502}={}){
 const records=[];await reportProviderFailure({response:new Response(body,{status,headers:{'content-type':type,'set-cookie':privateFixture,location:'https://fixture.invalid/'+privateFixture}}),logger:value=>records.push(value)});
 assert.equal(records.length,1);assert(!JSON.stringify(records).includes(privateFixture));return records[0];
}
test('provider HTML is reduced to a fixed gateway or edge classification without text, links or headers',async()=>{
 assert.deepEqual(await record('<html><h1>502 Bad Gateway</h1>'+privateFixture+'</html>'),{event:'superwin_provider_session_failure',status:502,kind:'invalid_response',contentKind:'html',bodyKind:'gateway_error'});
 const edge=await record('<html>Error code: 1102 '+privateFixture+'</html>');assert.equal(edge.bodyKind,'edge_error');assert.equal(edge.edgeCode,1102);
});
test('JSON diagnostics retain only documented/explicitly allowed codes and never messages or session values',async()=>{
 const known=await record(JSON.stringify({error:'LAUNCH_FAILED',message:privateFixture,launch_url:'https://fixture.invalid/'+privateFixture,session_id:privateFixture}),{type:'application/json'});assert.equal(known.providerCode,'LAUNCH_FAILED');
 const unknown=await record(JSON.stringify({error:privateFixture,message:privateFixture}),{type:'application/json'});assert.equal(unknown.providerCode,undefined);assert.equal(unknown.bodyKind,'json');
});
test('only the first eight KiB are inspected and logging errors never escape',async()=>{
 const r=await record('x'.repeat(8192)+'<html>Error code: 1102</html>'+privateFixture);assert.equal(r.bodyKind,'other');assert.equal(r.edgeCode,undefined);
 await assert.doesNotReject(reportProviderFailure({response:new Response('Bad gateway',{status:502}),logger:()=>{throw Error(privateFixture);}}));
});
test('network failures are fixed categories rather than exception text',async()=>{
 assert.equal(networkFailureKind({name:'TimeoutError',message:privateFixture}),'timeout');assert.equal(networkFailureKind({message:'Redirect '+privateFixture}),'redirect_refused');assert.equal(networkFailureKind({message:'TLS certificate '+privateFixture}),'tls_failure');assert.equal(networkFailureKind({message:privateFixture}),'network_failure');
 const records=[];await reportProviderFailure({kind:'anything '+privateFixture,logger:r=>records.push(r)});assert.equal(records[0].kind,'invalid_response');assert(!JSON.stringify(records).includes(privateFixture));
});
test('signed request bytes, one-attempt behavior and failure response remain identical to the restored transport',async t=>{
 const logs=[];t.mock.method(console,'warn',value=>logs.push(value));const requests=[];
 const env={CSA_KEY_ID:'isolated-key',CSA_SECRET:'isolated-signature-secret'};
 const run=fn=>fn(env,'POST','/v1/sessions',{game_id:'isolated-game',player_id:'isolated-player',currency:'ETB'},{now:1796759640000,fetcher:async(url,init)=>{requests.push({url,method:init.method,redirect:init.redirect,headers:init.headers,body:init.body});return new Response('<html>502 Bad Gateway '+privateFixture+'</html>',{status:502,headers:{'content-type':'text/html'}});}});
 const before=await run(original).catch(e=>({code:e.code,status:e.status}));const after=await run(candidate).catch(e=>({code:e.code,status:e.status}));
 assert.deepEqual(after,before);assert.deepEqual(requests[1],requests[0]);assert.equal(requests.length,2);assert.equal(logs.length,1);assert(!logs[0].includes(privateFixture));assert.equal(JSON.parse(logs[0]).bodyKind,'gateway_error');
});
test('successful sessions have no diagnostic or additional request',async t=>{
 const logs=[];t.mock.method(console,'warn',value=>logs.push(value));let calls=0;
 const data={currency:'ETB',demo:false,launch_url:'https://api.casinosoftwareaggregator.com/play/isolated-token'};
 assert.deepEqual(await candidate({CSA_KEY_ID:'isolated-key',CSA_SECRET:'isolated-secret'},'POST','/v1/sessions',{currency:'ETB'},{fetcher:async()=>{calls++;return Response.json(data);}}),data);assert.equal(calls,1);assert.equal(logs.length,0);
});
test('failed response keeps the original provider error and never retries',async t=>{
 const logs=[];t.mock.method(console,'warn',value=>logs.push(value));let calls=0;
 await assert.rejects(candidate({CSA_KEY_ID:'isolated-key',CSA_SECRET:'isolated-secret'},'POST','/v1/sessions',{currency:'ETB'},{fetcher:async()=>{calls++;return Response.json({error:'CURRENCY_NOT_SUPPORTED_BY_GAME',message:privateFixture},{status:400});}}),e=>e instanceof CandidateError&&e.code==='CURRENCY_NOT_SUPPORTED_BY_GAME'&&e.status===400);
 assert.equal(calls,1);assert.equal(JSON.parse(logs[0]).providerCode,'CURRENCY_NOT_SUPPORTED_BY_GAME');assert(!logs[0].includes(privateFixture));
});
