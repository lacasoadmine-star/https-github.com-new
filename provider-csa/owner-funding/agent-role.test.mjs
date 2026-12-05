import test from 'node:test';import assert from 'node:assert/strict';
import {installOwnerFunding} from './agent-wrapper.mjs';
import {SWAgentRoleNav,SWAgentAllowedView} from './agent-role-ui.mjs';
import {repairSupportRuntime,originalSupport,revisedSupport,originalGuard,strictGuard} from '../native-runtime/support-runtime.mjs';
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
test('original native guard is tightened independently of the declared portal, with no financial route changes',()=>{
 const check=new Function('a','l','i','_',strictGuard+'return true');
 const deny=()=>{throw Error('OWNER_ONLY');};
 for(const role of ['agent','cashier','admin'])for(const route of ['account-payment-settings','profile','permissions','credit-line','shops','users','telegram-settings'])assert.throws(()=>check(route,{role},{method:'POST'},deny),/OWNER_ONLY/);
 for(const route of ['transfer','agent-withdraw','withdrawal-cancel','password'])assert.equal(check(route,{role:'agent'},{method:'POST'},deny),true);
 assert.equal(check('profile',{role:'player'},{method:'POST'},deny),true);
 const fixture='original head;'+originalSupport+'\n'+originalGuard+'original tail;';
 const next=repairSupportRuntime(fixture);assert(next.includes(revisedSupport));assert.equal(next.replace(strictGuard+originalGuard,originalGuard).replace(revisedSupport,originalSupport),fixture);
 assert.throws(()=>repairSupportRuntime(fixture.replace(originalGuard,'')),/source changed/);
});
