import assert from 'node:assert/strict';
import test from 'node:test';
import {createHash,createHmac} from 'node:crypto';
import {scopeCorrelation,grantCorrelation,observeWalletCallback,observePlayAction} from './wallet-trace.mjs';

const env={REQUEST_GUARD_SECRET:'ISOLATED_CORRELATION_SECRET_DO_NOT_LOG'};
const player='fixture-player-only',grant='11111111-2222-4333-8444-555555555555';
const raw=' { "currency" : "ETB", "type" : "balance", "player_id" : "'+player+'", "extra":"DO_NOT_LOG_BODY" }\n';
const expectedScope=createHmac('sha256',env.REQUEST_GUARD_SECRET).update('csa-wallet-scope-v1\0'+player).digest('hex').slice(0,32);
const expectedGrant=createHash('sha256').update('superwin-provider-launch-v1\n'+grant).digest('hex').slice(0,16);
function capture(extra={}){
 const records=[],tasks=[];
 return{records,tasks,options:{log:r=>records.push(r),waitUntil:p=>tasks.push(p),...extra},drain:()=>Promise.all(tasks)};
}
function callback(body=raw,headers={}){
 const timestamp='1800000000',signature=createHmac('sha256','ISOLATED_SIGNING_SECRET').update(timestamp+'.'+body).digest('hex');
 return new Request('https://example.test/api/csa/wallet',{method:'POST',headers:{'content-type':'application/json','x-csa-key-id':'ISOLATED_KEY','x-csa-timestamp':timestamp,'x-csa-signature':signature,'x-extra':'UNCHANGED_HEADER',...headers},body});
}

test('shared correlations use the exact documented domain/key/truncation and reject invalid inputs',async()=>{
 assert.equal(await scopeCorrelation(player,env),expectedScope);
 assert.equal(await scopeCorrelation(player,env),await scopeCorrelation(player,{...env}));
 assert.notEqual(await scopeCorrelation('fixture-other-player',env),expectedScope);
 assert.notEqual(await scopeCorrelation(player,{REQUEST_GUARD_SECRET:'another-isolated-key'}),expectedScope);
 assert.equal(await grantCorrelation(grant),expectedGrant);
 for(const value of [null,{},'', 'bad player', 'x'.repeat(65)])assert.equal(await scopeCorrelation(value,env),null);
 assert.equal(await scopeCorrelation(player,{}),null);
 assert.equal(await grantCorrelation(player),null);
});

test('signed callback forwards original Request once with exact bytes and headers and returns the identical Response',async()=>{
 const request=callback(),before=[...request.headers],res=Response.json({status:'OK',balance:12345,email:'DO_NOT_LOG_EMAIL',phone:'DO_NOT_LOG_PHONE'},{headers:{'x-retained':'yes'}}),c=capture();let calls=0;
 const returned=await observeWalletCallback(request,env,async original=>{
  calls++;assert.equal(original,request);assert.deepEqual([...original.headers],before);
  const bytes=await original.arrayBuffer();assert.equal(Buffer.from(bytes).toString(),raw);
  assert.equal(createHmac('sha256','ISOLATED_SIGNING_SECRET').update(original.headers.get('x-csa-timestamp')+'.').update(Buffer.from(bytes)).digest('hex'),original.headers.get('x-csa-signature'));
  return res;
 },c.options);
 assert.equal(returned,res);assert.equal(calls,1);assert.equal(returned.headers.get('x-retained'),'yes');
 await c.drain();assert.equal(c.records.length,1);
 assert.equal(c.records[0].scopeCorrelation,expectedScope);assert.equal(c.records[0].status,'OK');assert.equal(c.records[0].httpStatus,200);
 assert.equal((await returned.json()).balance,12345);
 const evidence=JSON.stringify(c.records);
 for(const secret of [player,grant,env.REQUEST_GUARD_SECRET,'ISOLATED_SIGNING_SECRET','ISOLATED_KEY',request.headers.get('x-csa-signature'),'DO_NOT_LOG_BODY','DO_NOT_LOG_EMAIL','DO_NOT_LOG_PHONE','12345'])assert(!evidence.includes(secret));
});

test('financial movements and invalid callback shapes never log or clone their responses',async()=>{
 for(const payload of [{type:'debit',player_id:player,currency:'ETB',amount:987654,transaction_id:'PRIVATE_TX'},{type:'credit',player_id:player,currency:'ETB'},{type:'balance',player_id:player,currency:'USD'},{type:'balance',player_id:'bad player',currency:'ETB'},{}]){
  const req=callback(JSON.stringify(payload)),res=Response.json({status:'OK',balance:987654}),c=capture();let clones=0,calls=0;
  res.clone=()=>{clones++;throw Error('Movement response must not be inspected');};
  assert.equal(await observeWalletCallback(req,env,async original=>{calls++;assert.equal(original,req);await original.text();return res;},c.options),res);
  await c.drain();assert.equal(calls,1);assert.equal(clones,0);assert.deepEqual(c.records,[]);
 }
});

test('JSON and size guards never consume or alter unobservable requests',async()=>{
 for(const req of [callback(raw,{'content-type':'text/plain'}),callback(raw,{'content-length':'65537'}),new Request('https://example.test/other',{method:'POST',headers:{'content-type':'application/json'},body:raw})]){
  let clones=0;req.clone=()=>{clones++;throw Error('must skip');};const res=new Response('retained'),c=capture();
  assert.equal(await observeWalletCallback(req,env,original=>{assert.equal(original,req);return res;},c.options),res);
  await c.drain();assert.equal(clones,0);assert.deepEqual(c.records,[]);
 }
});

test('untrusted response error text is reduced to a fixed enum',async()=>{
 for(const [error,expected] of [['PLAY_SESSION_EXPIRED','PLAY_SESSION_EXPIRED'],['PRIVATE_EMAIL_OR_TOKEN','UNRECOGNIZED'],[{token:'PRIVATE_TOKEN'},'UNRECOGNIZED']]){
  const req=callback(),res=Response.json({status:'ERROR',error}),c=capture();
  await observeWalletCallback(req,env,async original=>{await original.text();return res;},c.options);await c.drain();
  assert.equal(c.records[0].errorCode,expected);assert(!JSON.stringify(c.records).includes('PRIVATE_'));
 }
});

test('forward failures remain the original error with no retry or raw error logging',async()=>{
 const req=callback(),originalError=Error('PRIVATE_NETWORK_DETAIL'),c=capture();let calls=0;
 await assert.rejects(observeWalletCallback(req,env,async original=>{calls++;await original.text();throw originalError;},c.options),error=>error===originalError);
 await c.drain();assert.equal(calls,1);assert.equal(c.records[0].errorCode,'TRANSPORT_ERROR');assert(!JSON.stringify(c.records).includes('PRIVATE_NETWORK_DETAIL'));
});

test('slow diagnostic request reads cannot delay the original callback response',async()=>{
 let streamController;const body=new ReadableStream({start(controller){streamController=controller;}});
 const req=new Request('https://example.test/api/csa/wallet',{method:'POST',headers:{'content-type':'application/json'},body,duplex:'half'}),res=Response.json({status:'OK',balance:7}),c=capture({readTimeoutMs:20});
 const returned=await Promise.race([observeWalletCallback(req,env,()=>res,c.options),new Promise((_,reject)=>setTimeout(()=>reject(Error('diagnostics delayed forwarding')),100))]);
 assert.equal(returned,res);assert.equal(await returned.text(),'{"status":"OK","balance":7}');
 streamController.enqueue(new TextEncoder().encode(raw));streamController.close();await c.drain();
 assert.equal(c.records.length,1);assert.equal(c.records[0].scopeCorrelation,expectedScope);assert.equal(c.records[0].responseBody,'unavailable');
});

test('logging, waitUntil, clocks and clone failures cannot change successful responses',async()=>{
 const request=callback(),res=Response.json({status:'OK',balance:1});request.clone=()=>{throw Error('clone failure');};
 assert.equal(await observeWalletCallback(request,env,()=>res,{now:()=>{throw Error('clock');},waitUntil:()=>{throw Error('wait');},log:()=>{throw Error('log');}}),res);
 const c=capture({log:()=>{throw Error('log');}}),body={action:'heartbeat',id:grant},heartbeat=Response.json({active:true});
 assert.equal(await observePlayAction(body,env,()=>heartbeat,c.options),heartbeat);await c.drain();
 const another=Response.json({active:true});assert.equal(await observePlayAction(body,env,()=>another,{waitUntil:()=>{throw Error('wait');},log:()=>Promise.reject(Error('log'))}),another);
});

test('Play actions preserve body identity, response, active state and shared correlations',async()=>{
 for(const [action,result] of [['create',{id:grant}],['open',{player_id:player,game_id:'58069',email:'DO_NOT_LOG_EMAIL'}],['heartbeat',{active:true}],['end',{active:false}]]){
  const body={action,...(action==='create'?{game_id:'58069'}:{id:grant})},before=JSON.stringify(body),res=Response.json(result),c=capture();let calls=0;
  assert.equal(await observePlayAction(body,env,original=>{calls++;assert.equal(original,body);return res;},c.options),res);
  assert.equal(JSON.stringify(body),before);await c.drain();assert.equal(calls,1);assert.equal(c.records.length,1);
  const event=c.records[0];assert.equal(event.action,action);assert.equal(event.grantCorrelation,expectedGrant);assert.equal(event.scopeCorrelation,action==='open'?expectedScope:null);assert.equal(event.active,typeof result.active==='boolean'?result.active:null);
  assert.deepEqual(await res.json(),result);const encoded=JSON.stringify(event);for(const secret of [player,grant,'DO_NOT_LOG_EMAIL',env.REQUEST_GUARD_SECRET])assert(!encoded.includes(secret));
 }
});

test('Play HTTP and safe errors remain distinct from active=true',async()=>{
 const body={action:'heartbeat',id:grant},res=Response.json({active:false,error:'PLAY_SESSION_EXPIRED'},{status:410}),c=capture();
 assert.equal(await observePlayAction(body,env,()=>res,c.options),res);await c.drain();
 assert.equal(c.records[0].httpStatus,410);assert.equal(c.records[0].active,false);assert.equal(c.records[0].errorCode,'PLAY_SESSION_EXPIRED');
});

test('unknown Play actions are forwarded once without observation',async()=>{
 const body={action:'PRIVATE_ACTION',id:'PRIVATE_ID'},res=Response.json({token:'PRIVATE_TOKEN'}),c=capture();let calls=0,clones=0;
 res.clone=()=>{clones++;throw Error('must skip');};
 assert.equal(await observePlayAction(body,env,original=>{calls++;assert.equal(original,body);return res;},c.options),res);
 await c.drain();assert.equal(calls,1);assert.equal(clones,0);assert.deepEqual(c.records,[]);
});

test('bounded response diagnostics do not wait on a stalled response body',async()=>{
 let controller;const res=new Response(new ReadableStream({start(value){controller=value;}}),{headers:{'content-type':'application/json'}}),c=capture({readTimeoutMs:10});
 assert.equal(await observePlayAction({action:'heartbeat',id:grant},env,()=>res,c.options),res);
 await c.drain();assert.equal(c.records[0].responseBody,'timeout');assert.equal(c.records[0].active,null);
 controller.close();assert.equal(await res.text(),'');
});

test('stream size limits and malformed response JSON never leak contents',async()=>{
 for(const [text,kind] of [['{"private":"'+'x'.repeat(9000)+'"}','too_large'],['PRIVATE_INVALID_JSON','invalid_json']]){
  const res=new Response(text,{headers:{'content-type':'application/json'}}),c=capture();
  assert.equal(await observePlayAction({action:'heartbeat',id:grant},env,()=>res,c.options),res);await c.drain();
  assert.equal(c.records[0].responseBody,kind);assert.equal(c.records[0].active,null);assert.equal(await res.text(),text);assert(!JSON.stringify(c.records).includes('PRIVATE_'));
 }
});
