import test from 'node:test';
import assert from 'node:assert/strict';
import {AWLivePermissionModel,AWLivePermissionTable,AWLivePermissionState} from '../permissions-live-helpers.mjs';

const knownKeys=['create_agents','create_players','block_accounts','deposits','withdrawals','non_direct_agents','non_direct_players','deposit_agents','withdraw_agents','block_agents','non_direct_transactions_agents','non_direct_block_agents','deposit_players','withdraw_players','block_players','non_direct_transactions_players','non_direct_block_players'];
const entries=model=>model.flatMap(group=>group.entries);
const group=(model,name)=>model.find(group=>group.name===name);

test('every current boolean appears once, retains its exact value and leaves the source untouched',()=>{
  const permissions=Object.fromEntries(knownKeys.map((key,index)=>[key,index%2===0]));
  const before=structuredClone(permissions),model=AWLivePermissionModel(permissions),actual=entries(model);
  assert.equal(actual.length,knownKeys.length);
  assert.deepEqual(actual.map(entry=>entry.key).sort(),[...knownKeys].sort());
  for(const entry of actual)assert.equal(entry.value,permissions[entry.key]);
  const cellEntries=model.flatMap(group=>group.rows.flatMap(row=>Object.values(row.cells).flat()));
  assert.deepEqual(cellEntries.map(entry=>entry.key).sort(),[...knownKeys].sort());
  assert.deepEqual(permissions,before);
});

test('financial, block and non-direct keys never become fabricated View, Modify or Export grants',()=>{
  const model=AWLivePermissionModel(Object.fromEntries(knownKeys.map(key=>[key,true])));
  const byKey=Object.fromEntries(entries(model).map(entry=>[entry.key,entry]));
  assert.equal(byKey.create_agents.action,'Create');
  assert.equal(byKey.create_players.action,'Create');
  assert.equal(byKey.block_accounts.resource,'Accounts');
  assert.equal(byKey.block_agents.action,'Block');
  assert.equal(byKey.block_players.action,'Block');
  assert.equal(byKey.deposit_agents.action,'Deposit');
  assert.equal(byKey.withdraw_players.action,'Withdraw');
  for(const key of ['deposits','withdrawals','non_direct_agents','non_direct_players','non_direct_transactions_agents','non_direct_transactions_players'])assert.equal(byKey[key].action,'Permission');
  assert.equal(byKey.non_direct_block_agents.resource,'Non-direct agents');
  assert.equal(byKey.non_direct_block_agents.action,'Block');
  for(const resource of model.flatMap(group=>group.rows))for(const action of ['View','Modify','Delete','Export'])assert.equal(resource.cells[action],undefined);
  assert.deepEqual(group(model,'Reports').columns,['View','Create','Modify','Delete','Export','Permission']);
  assert.ok(group(model,'Agents').columns.includes('Deposit'));
});

test('a broad report grant never implies subreport access and absent actions remain absent',()=>{
  const model=AWLivePermissionModel({view_reports:true,export_user_transactions:false,create_agents:false});
  const reports=group(model,'Reports');
  assert.equal(reports.rows.length,2);
  assert.deepEqual(reports.rows.map(row=>row.resource),['Reports','User transactions']);
  const root=reports.rows[0],transactions=reports.rows[1];
  assert.equal(root.cells.View[0].value,true);
  assert.equal(root.cells.Export,undefined);
  assert.equal(transactions.cells.View,undefined);
  assert.equal(transactions.cells.Export[0].value,false);
  assert.equal(group(model,'Agents').rows[0].cells.Create[0].value,false);
  assert.equal(group(model,'Agents').rows[0].cells.View,undefined);
});

test('known edit/modify aliases remain separate when their returned values conflict',()=>{
  const model=AWLivePermissionModel({edit_agents:true,modify_agents:false});
  const cells=group(model,'Agents').rows[0].cells;
  assert.deepEqual(cells.Modify.map(entry=>[entry.key,entry.value]),[['edit_agents',true],['modify_agents',false]]);
  assert.equal(entries(model).length,2);
});

test('unknown booleans stay literal while numbers, strings, level badges and nested metadata do not become grants',()=>{
  const model=AWLivePermissionModel({manage_accounts:true,view_unknown_scope:false,level:3,enabled:1,create_agents:'true',reports:{view:true},nullable:null});
  const actual=entries(model);
  assert.deepEqual(actual.map(entry=>[entry.key,entry.value,entry.action]),[['manage_accounts',true,'Permission'],['view_unknown_scope',false,'Permission']]);
  assert.ok(actual.every(entry=>!('level' in entry)&&!('count' in entry)));
  assert.equal(group(model,'Agents').entries.length,0);
  assert.equal(group(model,'Reports').entries.length,0);
});

test('desktop markup distinguishes false and missing cells without interactive permission controls',()=>{
  globalThis.AWEl=(type,props,...children)=>({type,props:props||{},children:children.flat()});
  const model=AWLivePermissionModel({create_agents:false});
  const tree=AWLivePermissionTable({group:group(model,'Agents')});
  const walk=node=>node&&typeof node==='object'?[node,...(node.children||[]).flatMap(walk)]:[];
  const nodes=walk(tree);
  const headers=nodes.filter(node=>node.type==='th'&&node.props.scope==='col');
  assert.deepEqual(headers.slice(1).map(node=>node.children[0]),['View','Create','Modify','Delete','Export']);
  assert.equal(nodes.filter(node=>node.props['aria-label']==='Permission not returned').length,4);
  assert.equal(nodes.filter(node=>node.type===AWLivePermissionState)[0].props.entry.value,false);
  assert.equal(nodes.some(node=>['input','button','select','form'].includes(node.type)),false);
  const enabled=AWLivePermissionState({entry:{key:'create_agents',label:'Create Agents',value:true}});
  const disabled=AWLivePermissionState({entry:{key:'create_agents',label:'Create Agents',value:false}});
  assert.equal(enabled.props['aria-label'],'Create Agents: Enabled');
  assert.equal(disabled.props['aria-label'],'Create Agents: Not enabled');
  delete globalThis.AWEl;
});
