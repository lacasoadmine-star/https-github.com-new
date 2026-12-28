import test from 'node:test';
import assert from 'node:assert/strict';
import {agentScope} from './scope.mjs';
test('Super Admin cannot use legacy staff writes, unchanged bodies for existing roles',async()=>{
 const origin='https://agentsystem.superwinn.net';
 const request=path=>new Request(origin+'/api/'+path,{method:'POST',headers:{origin,cookie:'sw_session=fixture'},body:'original'});
 for(const tier of ['agent','master_agent','super_agent','owner','super_admin']){
  const env={OWNER_CHECK:{fetch:async r=>{
   assert.equal(r.method,'GET');assert.equal(r.url,origin+'/api/agent-creation');
   return Response.json({actor:{id:'fixture',tier}});
  }}};
  for(const route of ['transfer','users','agent-withdrawal-settle','credit-line','commissions']){
   const req=request(route);
   assert.equal((await agentScope(req,env))?.status,tier==='super_admin'?403:undefined);
   assert.equal(await req.text(),'original');
  }
 }
 for(const route of ['agent-creation','login','logout','password','profile'])assert.equal(await agentScope(request(route),{}),undefined);
});
