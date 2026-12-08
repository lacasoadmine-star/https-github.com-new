import test from 'node:test';
import assert from 'node:assert/strict';
import {AWPaymentMethod,AWPaymentState,AWPaymentValue,AWPaymentMillis,AWPaymentMatches,AWPaymentStateOptions,AWPaymentPresetRange,AWPaymentCalendarDays} from '../payment-filter-helpers.mjs';

const row=Object.freeze({id:'deposit-001',request_id:'request-123',transaction_id:'transaction-456',public_id:'90071992547409931234',method:'agent',status:'completed',created_at:'2026-12-07T21:00:00Z',processed_at:'2026-12-08T09:05:59.999Z'});

test('payment filters preserve full IDs, including integers larger than the safe numeric range',()=>{
  assert.equal(AWPaymentMatches(row,{request_id:' request-123 ',transaction_id:'transaction-456',player_external_id:'90071992547409931234'}),true);
  assert.equal(AWPaymentMatches(row,{player_external_id:'90071992547409930000'}),false);
  assert.equal(AWPaymentMatches(row,{transaction_id:'transaction'}),false);
  assert.equal(AWPaymentMatches(row,{request_id:'deposit-001'}),false);
});

test('request ID falls back to the existing request row ID only for Payment Requests',()=>{
  assert.equal(AWPaymentValue({id:'request-42'},'request_id',true),'request-42');
  assert.equal(AWPaymentMatches({id:'request-42'},{request_id:'request-42'},true),true);
  assert.equal(AWPaymentMatches({id:'request-42'},{request_id:'request-42'},false),false);
});

test('payment methods retain actual names and normalize only supported EPOS/P2P spellings',()=>{
  assert.equal(AWPaymentMethod({method:'agent'}),'EPOS');
  assert.equal(AWPaymentMethod({payment_method:'p2p_transfer'}),'P2P Transfer');
  assert.equal(AWPaymentMethod({method:'p2p-transfer'}),'P2P Transfer');
  assert.equal(AWPaymentMethod({payment_method:'Actual Other Method'}),'Actual Other Method');
  assert.equal(AWPaymentMatches(row,{method:'EPOS'}),true);
  assert.equal(AWPaymentMatches(row,{method:'P2P Transfer'}),false);
  assert.equal(AWPaymentMatches(row,{method:''}),true);
});

test('state selector contains only normalized states present in loaded data',()=>{
  assert.equal(AWPaymentState('completed'),'Approved');
  assert.equal(AWPaymentState('pending'),'Pending');
  assert.deepEqual(AWPaymentStateOptions([{status:'completed'},{status:'paid'},{status:'pending'}]),[['','Both'],['Approved','Approved'],['Pending','Pending']]);
  assert.deepEqual(AWPaymentStateOptions([]),[['','Both']]);
  assert.equal(AWPaymentMatches(row,{status:'Approved'}),true);
  assert.equal(AWPaymentMatches(row,{status:'Pending'}),false);
});

test('date bounds use Addis Ababa time and include the entire selected day or minute',()=>{
  assert.equal(AWPaymentMillis('2026-12-08'),Date.parse('2026-12-07T21:00:00Z'));
  assert.equal(AWPaymentMillis('2026-12-08',true),Date.parse('2026-12-08T20:59:59.999Z'));
  assert.equal(AWPaymentMillis('2026-12-08T12:05',true),Date.parse('2026-12-08T09:05:59.999Z'));
  assert.equal(AWPaymentMillis('2026-12-08T12:05:30',true),Date.parse('2026-12-08T09:05:30.999Z'));
  assert.equal(AWPaymentMatches(row,{created_from:'2026-12-08',created_to:'2026-12-08'}),true);
  assert.equal(AWPaymentMatches({...row,created_at:'2026-12-07T20:59:59.999Z'},{created_from:'2026-12-08'}),false);
  assert.equal(AWPaymentMatches(row,{transaction_to:'2026-12-08T12:05'}),true);
  assert.equal(AWPaymentMatches({...row,processed_at:'2026-12-08T09:06:00Z'},{transaction_to:'2026-12-08T12:05'}),false);
});

test('Creation Date and Transaction Date filter the corresponding fields independently',()=>{
  assert.equal(AWPaymentMatches(row,{created_to:'2026-12-08T00:00',transaction_from:'2026-12-08T12:05'}),true);
  assert.equal(AWPaymentMatches(row,{created_from:'2026-12-08T12:05'}),false);
  assert.equal(AWPaymentMatches(row,{transaction_to:'2026-12-08T00:00'}),false);
  assert.equal(AWPaymentValue({created_at:'created',completed_at:'completed'},'transaction'),'completed');
  assert.equal(AWPaymentValue({created_at:'created'},'transaction'),'created');
});

test('missing or malformed dates are excluded only when the relevant bound is active',()=>{
  assert.equal(AWPaymentMatches({id:'no-date'},{}),true);
  assert.equal(AWPaymentMatches({id:'no-date'},{created_from:'2026-12-01'}),false);
  assert.equal(AWPaymentMatches(row,{created_from:'2026-02-30'}),false);
  for(const value of ['2026-02-30','2026-13-01','2026-01-01T24:00','2026-01-01T12:60','bad-date'])assert.ok(Number.isNaN(AWPaymentMillis(value)),value);
});

test('ranges retain existing legacy from/to selections and do not mutate rows',()=>{
  const before=JSON.stringify(row);
  assert.equal(AWPaymentMatches(row,{from:'2026-12-08',to:'2026-12-08'}),true);
  assert.equal(JSON.stringify(row),before);
});

test('presets follow Addis date across UTC midnight, month/year boundaries and leap years',()=>{
  const now=Date.parse('2026-12-31T22:00:00Z');
  assert.deepEqual(AWPaymentPresetRange('Today',now),{from:'2027-01-01T00:00',to:'2027-01-01T23:59'});
  assert.deepEqual(AWPaymentPresetRange('Yesterday',now),{from:'2026-12-31T00:00',to:'2026-12-31T23:59'});
  assert.deepEqual(AWPaymentPresetRange('This Month',now),{from:'2027-01-01T00:00',to:'2027-01-31T23:59'});
  assert.deepEqual(AWPaymentPresetRange('Last Month',now),{from:'2026-12-01T00:00',to:'2026-12-31T23:59'});
  assert.deepEqual(AWPaymentPresetRange('Last Month',Date.parse('2024-03-15T12:00Z')),{from:'2024-02-01T00:00',to:'2024-02-29T23:59'});
  const days=AWPaymentPresetRange('Last 90 Days',now);
  assert.equal((AWPaymentMillis(days.to)-AWPaymentMillis(days.from.slice(0,10)))/86400000,89+1439/1440);
});

test('calendar uses Monday first and correct leap month length',()=>{
  const feb=AWPaymentCalendarDays(2024,1);
  assert.deepEqual(feb.slice(0,4),[null,null,null,1]);
  assert.equal(feb.at(-1),29);
  assert.equal(AWPaymentCalendarDays(2026,5)[0],1);
});
