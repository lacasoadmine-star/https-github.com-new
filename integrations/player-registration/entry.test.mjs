import test from 'node:test';
import assert from 'node:assert/strict';
import source from './worker.mjs';
import release from './release/worker.mjs';

for(const [name,worker] of [['source',source],['release',release]]){
 test(name+': all four existing Player registration routes preserve the original creation receipt and payload',async()=>{
  for(const host of ['superwinn.net','nextwin.superwinn.net','play.superwinn.net','www.superwinn.net']){
   const origin='https://'+host;let calls=0;
   const request=new Request(origin+'/api/register',{method:'POST',headers:{origin,'content-type':'application/json','cf-connecting-ip':'192.0.2.10'},body:'{"username":"isolated-phone","adult":true}'});
   const env={PLAYER:{fetch:async actual=>{calls++;assert.equal(actual,request);assert.equal(actual.headers.get('cf-connecting-ip'),'192.0.2.10');assert.equal(await actual.text(),'{"username":"isolated-phone","adult":true}');return Response.json({ok:true},{status:201});}}};
   const response=await worker.fetch(request,env,{});assert.equal(response.status,201);assert.equal(calls,1);assert.equal(response.headers.has('set-cookie'),false);
  }
 });
 test(name+': Agent, other routes, insecure and foreign-origin registration cannot reach the Player service',async()=>{
  for(const [url,origin,status] of [
   ['https://agentsystem.superwinn.net/api/register','https://agentsystem.superwinn.net',404],
   ['https://superwinn.net/api/transfer','https://superwinn.net',404],
   ['http://superwinn.net/api/register','http://superwinn.net',404],
   ['https://superwinn.net/api/register','https://agentsystem.superwinn.net',403]
  ]){
   const r=await worker.fetch(new Request(url,{method:'POST',headers:{origin},body:'{}'}),{PLAYER:{fetch:()=>assert.fail('Original service must not receive this request')}},{});
   assert.equal(r.status,status);
  }
 });
}
