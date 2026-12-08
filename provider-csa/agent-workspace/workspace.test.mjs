import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Script} from 'node:vm';
import {createHash} from 'node:crypto';
import {AWRows,AWCompare,AWCSV,AWRoute,AWSum,AWColumn,AWReportRows,AWTransactionQuery,WORKSPACE_REVISION,patchAgentWorkspace} from './ui.mjs';
import {installAgentWorkspace} from './wrapper.mjs';
import {AWLivePermissionModel} from './permissions-live-helpers.mjs';
import {liveReferenceFontAssets} from './reference-assets.mjs';

test('live permission matrix retains each original boolean and does not invent missing action grants',()=>{
 const grants={deposit_players:true,withdraw_players:false,view_reports:false,edit_permissions:true,create_agents:'false',cashier_limit:100,notes:'Granted',extra:{view_reports:true}};
 const original=structuredClone(grants),model=AWLivePermissionModel(grants),entries=model.flatMap(group=>group.entries);
 assert.equal(entries.length,4);assert.deepEqual(Object.fromEntries(entries.map(entry=>[entry.key,entry.value])),{view_reports:false,deposit_players:true,withdraw_players:false,edit_permissions:true});
 const player=model.find(group=>group.name==='Players').rows[0];assert.equal(player.cells.Deposit[0].value,true);assert.equal(player.cells.Withdraw[0].value,false);assert.equal(player.cells.View,undefined);assert.equal(player.cells.Create,undefined);
 assert.equal(model.find(group=>group.name==='Reports').rows[0].cells.View[0].value,false);assert.equal(model.find(group=>group.name==='Agents').rows.length,0);assert.equal(AWLivePermissionModel(null).flatMap(group=>group.entries).length,0);
 assert.deepEqual(grants,original);
});

test('transaction filters retain multiple kinds, exact participant IDs and Addis Ababa dates',()=>{
 const params=new URLSearchParams(AWTransactionQuery({kinds:['agent_transfer','agent_withdrawal','agent_transfer'],from:'2026-12-07T05:00',to:'2026-12-09T00:00',participant_1_type:'player',participant_1_id:'90071992547409932',include_related:false}));
 assert.deepEqual(params.getAll('kind'),['agent_transfer','agent_withdrawal']);assert.equal(params.get('participant_1_id'),'90071992547409932');
 assert.equal(params.get('from'),'2026-12-07T05:00:00+03:00');assert.equal(params.get('include_related'),'false');
 assert.equal(new URLSearchParams(AWTransactionQuery({from:'2026-12-07T05:00:00+03:00'})).get('from'),'2026-12-07T05:00:00+03:00');
});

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

test('reports aggregate real scoped records exactly, deduplicate and exclude pending/reversed money',()=>{
  const accounts=[{id:'a',public_id:100100,username:'Agent',role:'agent'},{id:'p',public_id:100501,username:'Player',role:'player',parent_id:'a',created_at:'2026-12-06T21:30:00Z'}];
  const deposit={id:'d',transaction_id:'t',user_id:'p',agent_username:'Agent',amount:'90071992547409932',status:'completed',created_at:'2026-12-06T21:30:00Z'};
  const round={id:'r',user_id:'p',game:'Game',bet:'101',payout:'50',status:'settled',created_at:deposit.created_at};
  const operations={deposits:[deposit,{...deposit,id:'duplicate'}, {...deposit,id:'pending',transaction_id:'pending',status:'pending'}],withdrawals:[{...deposit,id:'w',transaction_id:'w',amount:'25',status:'approved'}],rounds:[round,{...round},{...round,id:'void',status:'refunded'}]};
  const report=AWReportRows(accounts,operations,{from:'2026-12-07',to:'2026-12-07'});
  assert.equal(report.agents[0].deposit_amount,deposit.amount);assert.equal(report.agents[0].deposit_count,1);
  assert.equal(report.players[0].withdrawal_amount,'25');assert.equal(report.agents[0].signups,1);assert.equal(report.agents[0].ftd_count,null);
  assert.deepEqual(report.items,[{id:'Game',game:'Game',players:1,bet_count:1,bets:'101',returns:'50',ggr:'51'}]);
  assert.equal(AWReportRows(accounts,operations,{to:'2026-12-06'}).agents[0].deposit_count,0);
  assert.equal(AWReportRows(accounts,operations,{to:'2026-12-06'}).items.length,0);
  assert.equal(operations.deposits.length,3);
  const alias=AWReportRows(accounts,{deposits:[{id:'external',player_external_id:100777,player_username:'External',agent_username:'Agent',status:'approved',amount:'50'}]});
  assert.equal(alias.players.find(row=>row.public_id===100777).deposit_amount,'50');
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

test('native font GET/HEAD responses preserve original binary bytes, length and MIME without calling the prior Worker',async()=>{
  const known={'latin-ext':'cedb374b05a35034cf96db185db4eeb8f8ce49e1a56197673702ff11b5533d6e','latin':'1404ca348bd75ef836f4dd8b6f2cc719458642d1237c368296b2fc652dca47dc'};
  assert.deepEqual(Object.keys(liveReferenceFontAssets).sort(),Object.keys(known).sort());
  const worker=installAgentWorkspace({fetch:async()=>assert.fail('Native Agent font must be served locally')});
  for(const [name,asset] of Object.entries(liveReferenceFontAssets)){
    const get=await worker.fetch(new Request('https://agentsystem.superwinn.net'+asset.path),{PORTAL:'agent'},{}),bytes=Buffer.from(await get.arrayBuffer());
    assert.equal(get.status,200);assert.equal(get.headers.get('content-type'),'font/woff2');assert.equal(get.headers.get('x-content-type-options'),'nosniff');assert.equal(get.headers.get('content-length'),String(bytes.length));assert.equal(bytes.subarray(0,4).toString(),'wOF2');assert.equal(createHash('sha256').update(bytes).digest('hex'),known[name]);assert.equal(asset.sha256,known[name]);assert.equal(get.headers.get('set-cookie'),null);
    const head=await worker.fetch(new Request('https://agentsystem.superwinn.net'+asset.path,{method:'HEAD'}),{PORTAL:'agent'},{});
    assert.equal(head.status,200);assert.equal((await head.arrayBuffer()).byteLength,0);for(const name of ['content-type','content-length','cache-control','x-content-type-options'])assert.equal(head.headers.get(name),get.headers.get(name));
  }
});

test('font serving leaves unknown assets, other portals and mutation requests untouched',async()=>{
  const path=Object.values(liveReferenceFontAssets)[0].path;
  for(const [urlPath,method,portal] of [[path,'GET','player'],[path,'HEAD','admin'],[path,'POST','agent'],['/assets/unknown-font.woff2','GET','agent']]){
    const request=new Request('https://agentsystem.superwinn.net'+urlPath,{method,...method==='POST'?{body:'original'}:{}}),response=new Response('unchanged-font-route',{status:418,headers:{'set-cookie':'existing','content-security-policy':"default-src 'none'"}});
    let calls=0;const worker=installAgentWorkspace({fetch:async actual=>{calls++;assert.equal(actual,request);return response;}});
    assert.equal(await worker.fetch(request,{PORTAL:portal},{}),response);assert.equal(calls,1);
  }
});

test('HTML transformation changes only Agent presentation and preserves CSP/cookies',async()=>{
  const html='<html><head><title>Existing</title><script src="/assets/agent-reference-v2134.js?old=1"></script></head><body><div id="root"></div></body></html>';
  const csp="default-src 'self'; font-src 'self'; img-src 'self' data:; connect-src 'self'";
  const prior={fetch:async()=>new Response(html,{headers:{'content-type':'text/html','content-security-policy':csp,'set-cookie':'unchanged','etag':'old'}})};
  const response=await installAgentWorkspace(prior).fetch(new Request('https://agentsystem.superwinn.net/'),{PORTAL:'agent'},{});
  assert.equal(response.headers.get('content-security-policy'),csp);assert.equal(response.headers.get('set-cookie'),'unchanged');
  assert.equal(response.headers.get('etag'),null);assert.equal(response.headers.get('cache-control'),'private, no-store');
  const next=await response.text();assert.ok(next.includes('data-agent-workspace'));assert.ok(next.includes('?workspace='+WORKSPACE_REVISION));assert.ok(next.includes('<div id="root"></div>'));
});

test('compiled patch retains auth, outcomes and the original reference withdrawal form',async context=>{
  const path=process.env.AGENT_BASELINE_JS;
  if(!path)return context.skip('Set AGENT_BASELINE_JS to the exported active frontend.');
  const original=await readFile(path,'utf8'),next=patchAgentWorkspace(original);
  new Script(next);assert.equal(patchAgentWorkspace(next),next);
  const before=original.slice(0,original.indexOf('function SWStaffApp('));
  assert.equal(next.split('a.jsx(AWLogin,{').length,2,'Only the public login presentation call is replaced');
  assert.equal(next.slice(0,next.indexOf('function SWStaffApp(')).replace('Re&&["owner","agent","cashier"].includes(d?.role)&&(d?.role!=="owner"||!new URLSearchParams(location.search).has("owner-tools"))?a.jsx(SWStaffApp,','Re&&["agent","cashier"].includes(d?.role)?a.jsx(SWStaffApp,').replace('a.jsx(AWLogin,{','a.jsx(f1,{').replace('id:"superwin-agent-username",autoComplete:"section-superwin-agent username"','autoComplete:"username"').replace('id:"superwin-agent-password",autoComplete:"section-superwin-agent current-password"','autoComplete:"current-password"').replace("title:'Withdraw From Player'","title:'Transfer To Player'"),before);
  for(const name of ['SWStaffTransfer','SWStaffWithdrawal','SWStaffTransactionDetail']){
    const start=original.indexOf('function '+name+'('),end=original.indexOf('\nfunction ',start+20);
    const retained=original.slice(start,end);
    assert.ok(next.includes(retained),'Retained '+name+' payload and guards');
  }
  assert.throws(()=>patchAgentWorkspace('unexpected source'),/BASE_CHANGED/);
});
