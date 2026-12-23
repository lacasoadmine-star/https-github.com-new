import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {normalizeOwnerPlan,calculateOwnerPlan,ownerPlanRequest} from './owner-plan.mjs';
const plan={period:'daily',rounds:10000,winBps:5000,lossBps:2000,rtpBps:9500,feeBps:1700,betsMinor:'10000000',profitTargetMinor:'215000',winTimeMinor:'100000',cashbackMinor:'0',commissionMinor:'0',operatingMinor:'100000'};
const owner={id:'owner-id',role:'owner',status:'active',username:'lacaso',public_id:'100002'};
const fixture=()=>{const rows=[],queries=[];return {rows,queries,async query(sql,args){
 queries.push(sql);
 if(sql.includes('pg_advisory_xact_lock'))return{rows:[]};
 if(sql.startsWith('INSERT INTO sw_rebuild.audit')){const r={details:JSON.parse(args[2]),created_at:'2026-12-23T00:00:00Z'};rows.unshift(r);return{rows:[{created_at:r.created_at}]};}
 if(sql.includes("details->>'key'"))return{rows:rows.filter(r=>r.details.key===args[2]).slice(0,1)};
 if(sql.includes('LIMIT 1'))return{rows:rows.slice(0,1)};
 if(sql.includes('LIMIT 20'))return{rows:rows.slice(0,20)};
 throw Error('unexpected SQL:'+sql);
}};};
const req=(operation,expectedRevision,extra={})=>({operation,expectedRevision,key:randomUUID(),...extra});
test('correct forecast, including 50/20/30 round split and 95% RTP',()=>{
 const r=calculateOwnerPlan(plan);assert.deepEqual([r.roundsWin,r.roundsLoss,r.roundsOther],[5000,2000,3000]);assert.equal(r.winsMinor,'9500000');assert.equal(r.ggrMinor,'500000');assert.equal(r.feeMinor,'85000');assert.equal(r.profitMinor,'215000');assert.equal(r.forecastStatus,'ON_TARGET');
});
test('98% is a forecast and 105% has negative GGR with zero estimated fee',()=>{
 const r=calculateOwnerPlan({...plan,rtpBps:9800});assert.equal(r.profitMinor,'-34000');assert.equal(r.forecastStatus,'RED_ALERT');
 const l=calculateOwnerPlan({...plan,rtpBps:10500});assert.equal(l.profitMinor,'-700000');assert.equal(l.feeMinor,'0');
});
test('percentages must fit 100%, round counts sum exactly and costs are distinct',()=>{
 assert.throws(()=>normalizeOwnerPlan({...plan,winBps:9800,lossBps:2000}),/INVALID_PLAN_DISTRIBUTION/);
 const r=calculateOwnerPlan({...plan,rounds:7,winBps:3333,lossBps:3333});assert.equal(r.roundsWin+r.roundsLoss+r.roundsOther,7);
 assert.equal(calculateOwnerPlan({...plan,operatingMinor:'200000'}).profitMinor,'115000');
 assert.throws(()=>normalizeOwnerPlan({...plan,feeBps:10001}),/INVALID_PLAN/);
});
test('owner authorization, durable updates, exact retry, stale revision and transitions',async()=>{
 const db=fixture();
 for(const actor of [{...owner,role:'agent'},{...owner,status:'blocked'},{...owner,public_id:'100003'},{...owner,username:'other'}])await assert.rejects(ownerPlanRequest(db,actor,'GET'),e=>e.status===403);
 assert.equal(db.queries.length,0);
 assert.equal((await ownerPlanRequest(db,owner,'GET')).state,'not_configured');
 const save=req('save',0,{plan});const first=await ownerPlanRequest(db,owner,'POST',save);assert.equal(first.revision,1);assert.equal(first.state,'saved');
 const again=await ownerPlanRequest(db,owner,'POST',save);assert.equal(again.replayed,true);assert.equal(db.rows.length,1);
 await assert.rejects(ownerPlanRequest(db,owner,'POST',{...save,plan:{...plan,rtpBps:9800}}),e=>e.code==='REQUEST_KEY_CONFLICT');
 await assert.rejects(ownerPlanRequest(db,owner,'POST',req('start',0)),e=>e.code==='PLAN_REVISION_CONFLICT');
 assert.equal((await ownerPlanRequest(db,owner,'POST',req('start',1))).state,'monitoring');
 assert.equal((await ownerPlanRequest(db,owner,'POST',req('save',2,{plan:{...plan,rtpBps:9800}}))).state,'monitoring');
 assert.equal((await ownerPlanRequest(db,owner,'POST',req('pause',3))).state,'paused');
 assert.equal((await ownerPlanRequest(db,owner,'POST',req('resume',4))).state,'monitoring');
 assert.equal((await ownerPlanRequest(db,owner,'POST',req('stop',5))).state,'stopped');
 const last=await ownerPlanRequest(db,owner,'GET');assert.equal(last.revision,6);assert.equal(last.plan.rtpBps,9800);assert.equal(last.history.length,6);
 assert.ok(db.queries.every(q=>q.includes('sw_rebuild.audit')||q.includes('pg_advisory_xact_lock')));
 assert.ok(db.rows.every(r=>r.details.moves_wallet===false));
});
