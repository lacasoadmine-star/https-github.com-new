import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Script} from 'node:vm';
import {AWRows,AWCompare,AWCSV,AWRoute,AWSum,AWColumn,patchAgentWorkspace} from './ui.mjs';
import {installAgentWorkspace} from './wrapper.mjs';

test('sorts ETB minor units and large identifiers without floating point loss',()=>{
  assert.equal(AWCompare('90071992547409931','90071992547409932'),-1);
  const columns=[AWColumn('amount','Amount',row=>row.amount),AWColumn('username','Username',row=>row.username)];
  const rows=[{amount:'90071992547409932',username:'Zulu'},{amount:'25',username:'Alpha'},{amount:'90071992547409931',username:'Beta'}];
  assert.deepEqual(AWRows(rows,columns,'',{id:'amount',direction:'asc'}).map(row=>row.username),['Alpha','Beta','Zulu']);
  assert.deepEqual(AWRows(rows,columns,'be',null).map(row=>row.username),['Beta']);
  assert.equal(AWSum(rows,'amount'),180143985094819888n);
  assert.deepEqual(rows.map(row=>row.username),['Zulu','Alpha','Beta']);
});

test('CSV preserves exact values, quotes cells and neutralizes formulas',()=>{
  const csv=AWCSV([AWColumn('name','Username',row=>row.name),AWColumn('note','Notes',row=>row.note)],[{name:'=SUM(1,2)',note:'a,"b"\nline'},{name:'12345678901234567890',note:null}]);
  assert.ok(csv.startsWith('\ufeff"Username","Notes"'));
  assert.ok(csv.includes('"\'=SUM(1,2)"'));
  assert.ok(csv.includes('"a,""b""\nline"'));
  assert.ok(csv.includes('"12345678901234567890"'));
});

test('Back/deep links only accept known Agent pages and public numeric account IDs',()=>{
  assert.deepEqual(AWRoute('#page=history&account=100002'),{view:'history',account:'100002'});
  assert.deepEqual(AWRoute('#page=javascript:alert(1)&account=/api/me'),{view:'agents',account:''});
  assert.deepEqual(AWRoute('#page=profile'),{view:'profile',account:''});
});

test('all API, financial, login, game, non-Agent and failed responses are identical pass-through',async()=>{
  const paths=['/api/transfer','/api/agent-withdrawal-settle','/api/permissions','/api/account-limits','/api/login','/api/logout','/api/owner-funding','/api/local/spin','/games/csa_58069'];
  for(const path of paths){
    const request=new Request('https://agentsystem.superwinn.net'+path,{method:'POST',body:'unchanged-body'}),response=new Response('existing-response',{status:200,headers:{'set-cookie':'existing-cookie'}});
    const prior={fetch:async passed=>{assert.equal(passed,request);assert.equal(await passed.text(),'unchanged-body');return response;}};
    assert.equal(await installAgentWorkspace(prior).fetch(request,{PORTAL:'agent'},{}),response);
  }
  for(const [method,portal,status] of [['GET','player',200],['HEAD','agent',200],['GET','agent',401],['GET','agent',503]]){
    const response=new Response('existing',{status});
    assert.equal(await installAgentWorkspace({fetch:async()=>response}).fetch(new Request('https://agentsystem.superwinn.net/',{method}),{PORTAL:portal},{}),response);
  }
});

test('HTML transformation changes only Agent presentation and preserves CSP/cookies',async()=>{
  const html='<html><head><title>Existing</title><script src="/assets/agent-reference-v2134.js?old=1"></script></head><body><div id="root"></div></body></html>';
  const prior={fetch:async()=>new Response(html,{headers:{'content-type':'text/html','content-security-policy':"default-src 'self'",'set-cookie':'unchanged','etag':'old'}})};
  const response=await installAgentWorkspace(prior).fetch(new Request('https://agentsystem.superwinn.net/'),{PORTAL:'agent'},{});
  assert.equal(response.headers.get('content-security-policy'),"default-src 'self'");assert.equal(response.headers.get('set-cookie'),'unchanged');
  assert.equal(response.headers.get('etag'),null);assert.equal(response.headers.get('cache-control'),'private, no-store');
  const next=await response.text();assert.ok(next.includes('data-agent-workspace'));assert.ok(next.includes('?workspace=agent-workspace-20261208-r1'));assert.ok(next.includes('<div id="root"></div>'));
});

test('active compiled Agent patch keeps original financial forms, auth and outcome code byte-identical',async context=>{
  const path=process.env.AGENT_BASELINE_JS;
  if(!path)return context.skip('Set AGENT_BASELINE_JS to the exported active frontend.');
  const original=await readFile(path,'utf8'),next=patchAgentWorkspace(original);
  new Script(next);assert.equal(patchAgentWorkspace(next),next);
  const before=original.slice(0,original.indexOf('function SWStaffApp('));
  assert.equal(next.slice(0,next.indexOf('function SWStaffApp(')).replace('Re&&["owner","agent","cashier"].includes(d?.role)&&(d?.role!=="owner"||!new URLSearchParams(location.search).has("owner-tools"))?a.jsx(SWStaffApp,','Re&&["agent","cashier"].includes(d?.role)?a.jsx(SWStaffApp,'),before);
  for(const name of ['SWStaffTransfer','SWStaffWithdrawal','SWStaffTransactionDetail']){
    const start=original.indexOf('function '+name+'('),end=original.indexOf('\nfunction ',start+20);
    assert.ok(next.includes(original.slice(start,end)),'Retained '+name);
  }
  assert.throws(()=>patchAgentWorkspace('unexpected source'),/BASE_CHANGED/);
});
