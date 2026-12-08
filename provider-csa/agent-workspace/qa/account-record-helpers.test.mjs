import test from 'node:test';
import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';
import {AWText} from '../ui.mjs';
import * as account from '../account-presentation-helpers.mjs';

// The retained host renderer supplies transaction labels. These fixtures provide
// actual returned kind_label values without importing a production Worker export.
function SRTransactionLabel(row) {return row.kind_label||'—';}
const functions=[AWText,SRTransactionLabel,account.AWAccountState,account.AWAccountSessionId,account.AWAccountRecordValue,account.AWAccountRecordFilterFields,account.AWAccountRecordRows];
const helpers=runInNewContext(functions.map(value=>value.toString()).join('\n')+'\n({AWAccountRecordFilterFields,AWAccountRecordRows})',{
  ie:()=>assert.fail('Local filtering must not call an API'),
  fetch:()=>assert.fail('Local filtering must not make a request')
});
const fields=(tab,rows,filters)=>JSON.parse(JSON.stringify(helpers.AWAccountRecordFilterFields(tab,rows,filters)));
const ids=(tab,rows,filters)=>Array.from(helpers.AWAccountRecordRows(tab,rows,filters),row=>row.id);

test('Wallet filters preserve exact large identifiers and original records',()=>{
  const rows=Object.freeze([
    Object.freeze({id:'90071992547409931',kind:'agent_transfer',kind_label:'Agent Transfer',created_at:'2026-12-07T20:59:59Z',amount:'999999999999999999'}),
    Object.freeze({id:'90071992547409932',kind:'agent_withdrawal',kind_label:'Agent Withdrawal',created_at:'2026-12-07T21:00:00Z',amount:'25'})
  ]);
  assert.deepEqual(ids('Wallets',rows,{record_id:'90071992547409932'}),['90071992547409932']);
  assert.deepEqual(ids('Wallets',rows,{kind:'Agent Transfer'}),['90071992547409931']);
  assert.deepEqual(ids('Wallets',rows,{from:'2026-12-08',to:'2026-12-08'}),['90071992547409932']);
  assert.equal(rows[0].amount,'999999999999999999');
  assert.equal(helpers.AWAccountRecordRows('Wallets',rows,{})[0],rows[0]);
});

test('Only supported returned fields become filter controls',()=>{
  assert.deepEqual(fields('Sessions',[{id:'s1'}]).map(field=>field.id),['record_id']);
  assert.deepEqual(fields('Wallets',[]),[]);
  assert.deepEqual(fields('General',[{id:'a',created_at:'2026-12-08T00:00:00Z'}]),[]);
  const planFields=fields('Commission Plans',[{id:'plan',active:true,basis:'deposit'},{id:'plan2',active:false,basis:'withdrawal'}]);
  assert.deepEqual(planFields.map(field=>field.id),['state','source']);
  assert.deepEqual(planFields[0].options,[['','All'],['Active','Active'],['Paused','Paused']]);
});

test('Plan filters combine real state, source, income and calculation dates',()=>{
  const rows=[
    {id:'a',active:true,basis:'deposit',income_type:'direct',next_calculation_at:'2026-12-08T09:00:00Z'},
    {id:'b',active:false,basis:'withdrawal',income_type:'direct',next_calculation_at:'2026-12-08T18:00:00Z'},
    {id:'c',active:true,basis:'deposit',income_type:'shared',next_calculation_at:null}
  ];
  assert.deepEqual(ids('Commission Plans',rows,{state:'Active',source:'deposit',income:'direct',from:'2026-12-08',to:'2026-12-08'}),['a']);
  assert.deepEqual(ids('Commission Plans',rows,{state:'Active'}),['a','c']);
  assert.deepEqual(ids('Commission Plans',rows,{to:'2026-12-08'}),['a','b']);
});

test('Session filters use visible masked IDs and only actual IP/country values',()=>{
  const token='abcdef1234567890'.repeat(4);
  const rows=[{id:token,created_at:'2026-12-08T00:00:00Z',ip:'192.0.2.1',country:'ET'},{id:'record-2',created_at:null,login_ip:'192.0.2.2'}];
  assert.deepEqual(ids('Sessions',rows,{record_id:'abcdef12…',country:'ET',ip:'192.0.2.1'}),[token]);
  assert.deepEqual(ids('Sessions',rows,{record_id:token}),[]);
  assert.deepEqual(ids('Sessions',rows,{ip:'192.0.2.2'}),['record-2']);
  assert.deepEqual(ids('Sessions',rows,{from:'2026-12-08'}),[token]);
  assert.deepEqual(fields('Sessions',rows).find(field=>field.id==='country').options,[['','All'],['ET','ET']]);
});

test('Applied filters remain clearable after a refresh returns no rows',()=>{
  const filters={record_id:'90071992547409932',kind:'Agent Transfer',from:'2026-12-08',to:'2026-12-08'};
  assert.deepEqual(fields('Wallets',[],filters).map(field=>field.id),['record_id','kind','from','to']);
  assert.deepEqual(fields('Wallets',[],filters).find(field=>field.id==='kind').options,[['','All'],['Agent Transfer','Agent Transfer']]);
  assert.deepEqual(ids('Wallets',[],filters),[]);
});
