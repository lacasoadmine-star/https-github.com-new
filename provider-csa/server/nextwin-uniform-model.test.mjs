import test from 'node:test';import assert from 'node:assert/strict';
import {TIERS,MODEL_RULES,tierForRoll,evaluateUniformRound} from './nextwin-uniform-model.mjs';
test('all10,000 possible rolls yield exactly4% hit rate and85% theoretical gross RTP',()=>{
 let hits=0,total=0;const counts=new Map();
 for(let roll=0;roll<10000;roll++){const t=tierForRoll(roll);if(t.multiplier)hits++;total+=t.multiplier;counts.set(t.multiplier,(counts.get(t.multiplier)||0)+1);}
 assert.equal(hits,400);assert.equal(total,8500);
 assert.deepEqual([...counts],[[0,9600],[5,260],[20,100],[60,32],[410,8]]);
 assert.equal(TIERS.reduce((a,t)=>a+t.weight,0),10000);
});
test('gross payout uses integer ETB minor units at every tier boundary',()=>{
 for(const [roll,multiplier]of [[0,0],[9599,0],[9600,5],[9859,5],[9860,20],[9959,20],[9960,60],[9991,60],[9992,410],[9999,410]]){
  let calls=0;const r=evaluateUniformRound('101',{randomBelow:max=>{calls++;assert.equal(max,10000);return roll;}});
  assert.equal(calls,1);assert.equal(r.win_minor,String(101n*BigInt(multiplier)));
  assert.equal(r.status,multiplier?'win':'loss');
 }
 assert.equal(evaluateUniformRound('4000000',{randomBelow:()=>9999}).win_minor,'1640000000');
});
test('malformed amounts and invalid randomness cannot make an accepted result',()=>{
 for(const v of [0,100,'0','99','4000001','NaN','1e2','100.00','-100',null])assert.throws(()=>evaluateUniformRound(v));
 for(const v of [-1,10000,1.1,NaN,'9600',Infinity])assert.throws(()=>tierForRoll(v));
 assert.throws(()=>evaluateUniformRound('100',{randomBelow:()=>10000}));
});
test('published policy is immutable and explicitly excludes external provider overrides',()=>{
 assert.equal(MODEL_RULES.provider_games_modified,false);assert.equal(MODEL_RULES.theoretical_rtp,'0.85');
 assert.ok(Object.isFrozen(MODEL_RULES));assert.ok(TIERS.every(Object.isFrozen));
 assert.equal(evaluateUniformRound('100',{randomBelow:()=>9600}).multiplier,'5');
});
