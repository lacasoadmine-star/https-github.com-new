import test from 'node:test';import assert from 'node:assert/strict';import http from 'node:http';
import {installOwnerFunding} from './agent-wrapper.mjs';
import {SWAgentRoleNav,SWAgentAllowedView} from './agent-role-ui.mjs';
import {repairSupportRuntime,originalSupport,revisedSupport,installOwnerHttpBoundary} from '../native-runtime/support-runtime.mjs';
const origin='https://agentsystem.superwinn.net';
test('ordinary Agents see only the requested operational menu, with no administrator pages',()=>{
 const keys=['agents','players','payments','cash-withdrawals','reports','performance-report','product-report','bets','permissions','credit-lines','commissions','game-overview','telegram-settings','owner-funding','tournaments','reserve','shops','cashiers','agent-finance'];
 for(const role of ['agent','cashier','admin']){const result=SWAgentRoleNav(keys.map(id=>[id]),{role}).map(([id])=>id);assert.deepEqual(result,keys.slice(0,8));for(const key of keys.slice(8))assert.equal(SWAgentAllowedView(key,{role}),false);}
 assert.equal(SWAgentRoleNav(keys.map(id=>[id]),{role:'owner'}).length,keys.length);
});
test('server gate refuses ordinary roles even for direct administrative URLs and forged settings writes',async()=>{
 for(const role of ['agent','cashier','admin','player']){
  let delivered=0;
  const app=installOwnerFunding({fetch:async request=>{assert.equal(new URL(request.url).pathname,'/api/me');return Response.json({role,status:'active'});}},{fetchBackend:async()=>{delivered++;return Response.json({});}});
  const env={PORTAL:'agent',STUDIO_GAMES:{fetch:async()=>new Response(null,{status:204})}};
  for(const path of ['/management','/operations','/api/bt-management','/api/local/metrics','/api/dashboard/overview','/api/account-payment-settings']){
   const method=path==='/api/account-payment-settings'?'POST':'GET';
   const r=await app.fetch(new Request(origin+path,{method,headers:{cookie:'sw_session=fixture',origin,'content-type':'application/json'},...(method==='POST'?{body:'{"id":"another-agent"}'}:{})}),env);
   assert.equal(r.status,403,role+' '+path);
  }
  assert.equal(delivered,0);
 }
});
test('support replacement preserves the original canonical router and startup tests byte for byte',()=>{
 const fixture='original head;'+originalSupport+'original tail;';const next=repairSupportRuntime(fixture);assert(next.includes(revisedSupport));assert.equal(next.replace(revisedSupport,originalSupport),fixture);assert.throws(()=>repairSupportRuntime('wrong source'),/source changed/);
});

test('production HTTP boundary rejects forged Agent settings writes and forwards Owner body exactly once',async()=>{
 let settings=0,body='';
 const server=http.createServer(async(req,res)=>{
  if(req.url==='/api/me'){res.setHeader('content-type','application/json');res.end(JSON.stringify({role:req.headers.cookie==='sw_session='+'a'.repeat(64)?'owner':'agent',status:'active'}));return;}
  if(req.url==='/api/account-payment-settings'){settings++;for await(const b of req)body+=b;res.end('saved');return;}
  res.end('original handler');
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const port=server.address().port,restore=installOwnerHttpBoundary(http.Server,{port});
 try{
  const url='http://127.0.0.1:'+port+'/api/account-payment-settings';
  const no=await fetch(url,{method:'POST',headers:{cookie:'sw_session='+'b'.repeat(64),host:'forged.test'},body:'{"id":"other-agent"}'});assert.equal(no.status,403);assert.equal(settings,0);
  const yes=await fetch(url,{method:'POST',headers:{cookie:'sw_session='+'a'.repeat(64)},body:'{"id":"fixture-agent"}'});assert.equal(yes.status,200);assert.equal(settings,1);assert.equal(body,'{"id":"fixture-agent"}');
  assert.equal(await(await fetch('http://127.0.0.1:'+port+'/api/transfer',{method:'POST',body:'unchanged'})).text(),'original handler');
 }finally{restore();await new Promise(resolve=>server.close(resolve));}
});
