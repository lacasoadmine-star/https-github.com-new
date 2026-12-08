import test from 'node:test';
import assert from 'node:assert/strict';
import {AWProductReportRows,AWProductTotals,AWProductMetricRows,AWCommissionDetail} from '../product-report-helpers.mjs';

const accounts=[
  {id:'qa-owner',public_id:100,username:'QA Owner',role:'owner',currency:'ETB'},
  {id:'qa-agent',public_id:101,username:'QA Agent',role:'agent',parent_id:'qa-owner',currency:'ETB'},
  {id:'qa-player',public_id:102,username:'QA Player',role:'player',parent_id:'qa-agent',currency:'ETB'},
  {id:'qa-empty',public_id:103,username:'QA Empty',role:'player',parent_id:'qa-agent',currency:'ETB'}
];
const round=(id,overrides={})=>({id,user_id:'qa-player',bet:'1000',payout:'250',product:'casino',status:'settled',created_at:'2026-12-06T20:30:00Z',...overrides});

test('product totals use exact minor units and only the real direct account attribution',()=>{
  const source={rounds:[round('qa-1'),round('qa-1'),round('qa-2',{bet:'90071992547409930',payout:'90071992547400000',product:'sport',ngr:'9000'}),round('qa-pending',{status:'pending'}),round('qa-unknown',{status:undefined})]};
  const before=structuredClone({accounts,source});
  const result=AWProductReportRows(accounts,source);
  const agent=result.agents.find(row=>row.id==='qa-agent').report_wallet,player=result.players.find(row=>row.id==='qa-player').report_wallet;
  assert.deepEqual(agent,player);
  assert.equal(agent.total_turnover,'90071992547410930');
  assert.equal(agent.total_win,'90071992547400250');
  assert.equal(agent.total_ggr,'10680');
  assert.equal(agent.casino_turnover,'1000');
  assert.equal(agent.sport_ngr,'9000');
  assert.equal(agent.casino_ngr,null);
  assert.equal(agent.total_ngr,null);
  assert.equal(result.agents.find(row=>row.id==='qa-owner').report_wallet.total_turnover,null);
  assert.equal(result.players.find(row=>row.id==='qa-empty').report_wallet.total_turnover,null);
  assert.deepEqual(AWProductTotals(result.agents),agent);
  assert.deepEqual({accounts,source},before);
});

test('unknown identities, invalid money and unknown settlement never create report accounts or zero totals',()=>{
  const result=AWProductReportRows(accounts,{rounds:[
    round('qa-foreign',{user_id:'outside-authorized-list',username:'QA Player'}),
    round('qa-unsafe',{bet:Number.MAX_SAFE_INTEGER+1}),round('qa-decimal',{bet:'1.50'}),
    round('qa-negative',{payout:'-20'}),round('qa-unstated',{status:undefined}),
    round(null),round('qa-failed',{status:'failed'})
  ]});
  assert.equal(result.players.length,2);
  assert.equal(result.agents.length,2);
  for(const row of [...result.agents,...result.players])assert.equal(row.report_wallet.total_turnover,null);
});

test('explicit known agent identity is respected and ambiguous usernames cannot assign another account',()=>{
  const duplicateNames=[...accounts,{...accounts[2],id:'qa-player-duplicate',public_id:104}];
  const result=AWProductReportRows(duplicateNames,{rounds:[
    round('qa-explicit',{agent_id:'qa-owner'}),
    round('qa-ambiguous',{user_id:undefined,username:'QA Player'}),
    round('qa-missing-agent',{agent_id:'outside-authorized-list'})
  ]});
  assert.equal(result.agents.find(row=>row.id==='qa-owner').report_wallet.total_turnover,'1000');
  assert.equal(result.agents.find(row=>row.id==='qa-agent').report_wallet.total_turnover,null);
  assert.equal(result.players.find(row=>row.id==='qa-player').report_wallet.total_turnover,'2000');
  assert.equal(result.players.find(row=>row.id==='qa-player-duplicate').report_wallet.total_turnover,null);
});

test('Addis Ababa date boundaries apply to round creation and category is never inferred from a game name',()=>{
  const result=AWProductReportRows(accounts,{rounds:[
    round('qa-out',{created_at:'2026-12-06T20:59:59Z'}),
    round('qa-in',{created_at:'2026-12-06T21:00:00Z',product:undefined,game:'Sport Casino Game'}),
    round('qa-late',{created_at:'2026-12-07T21:00:00Z'}),
    round('qa-invalid-date',{created_at:'invalid'})
  ]},{from:'2026-12-07',to:'2026-12-07'});
  const wallet=result.players[0].report_wallet;
  assert.equal(wallet.total_turnover,'1000');
  assert.equal(wallet.sport_turnover,null);
  assert.equal(wallet.casino_turnover,null);
});

test('unknown and mixed currencies do not produce a misleading combined monetary total',()=>{
  const unknown=accounts.map(({currency,...row})=>row);
  const noCurrency=AWProductReportRows(unknown,{rounds:[round('qa-no-currency')]}).players[0].report_wallet;
  assert.equal(noCurrency.currency,null);
  assert.equal(noCurrency.total_turnover,null);
  const suppliedCurrency=AWProductReportRows(unknown,{rounds:[round('qa-currency',{currency:'ETB'})]}).players[0].report_wallet;
  assert.equal(suppliedCurrency.currency,'ETB');
  assert.equal(suppliedCurrency.total_turnover,'1000');
  const mixed=AWProductReportRows(accounts,{rounds:[round('qa-etb'),round('qa-usd',{currency:'USD'})]});
  assert.equal(mixed.players[0].report_wallet.currency,null);
  assert.equal(mixed.players[0].report_wallet.total_turnover,null);
});

test('wallet fields follow the reference order and absent report metadata stays unavailable',()=>{
  globalThis.AWText=value=>value==null||value===''?'—':String(value);
  globalThis.AWMoney=value=>value==null?'—':String(value);
  globalThis.AWDisplayDate=value=>value||'—';
  globalThis.AWEl=(type,props,...children)=>({type,props,children});
  globalThis.SWStaffSheet='sheet';globalThis.SRFields='fields';
  assert.deepEqual(AWProductMetricRows({}).map(([label])=>label),['Currency','Sport Turnover','Sport Win','Sport GGR','Sport NGR','Casino Turnover','Casino Win','Casino GGR','Casino NGR','Total Turnover','Total Win','Total GGR','Total NGR']);
  assert.ok(AWProductMetricRows({}).every(([,value])=>value==='—'));
  const sheet=AWCommissionDetail({row:{id:'qa-calculation',deposit_minor:'1000',withdrawal_minor:'250'},onClose:()=>{}});
  const fields=sheet.children[0].children[0].props.rows;
  assert.deepEqual(fields.map(([label])=>label),['Calculation ID','Commission Name','From','To','Source','Source Amount','Calculated At','Calculated Amount','Currency','Source Direction','Income Type','Online Providers','Agents']);
  assert.equal(fields.find(([label])=>label==='Source Amount')[1],'1250');
  assert.equal(fields.find(([label])=>label==='Online Providers')[1],'—');
  assert.equal(fields.find(([label])=>label==='Agents')[1],'—');
  for(const name of ['AWText','AWMoney','AWDisplayDate','AWEl','SWStaffSheet','SRFields'])delete globalThis[name];
});
