import test from 'node:test';
import assert from 'node:assert/strict';
import {MODEL,IDENTITY,LAW_AUDIT,GAME_ID,createSecureIndex,createM40Sampler,roundFromStops,evaluateM40} from '../model.mjs';
import {SYMBOLS,COEFFICIENTS,LINE_PATHS} from '../reference.mjs';
import {verifyM40Model,verifyM40Receipt} from '../../../player-machines/ssg72/multi-hot-40/receipt.mjs';
import {M40_LINE_PATHS} from '../../../player-machines/ssg72/multi-hot-40/line-paths.mjs';
import {winningStops} from './fixture.mjs';

test('M40 independent identity, complete immutable geometry and public arithmetic match its own frontend',()=>{
  assert.equal(GAME_ID,'ssg72_multi_hot_40_v1');assert.equal(MODEL.enabled,false);
  assert.equal(MODEL.rows,4);assert.equal(MODEL.paylines,40);assert.deepEqual(LINE_PATHS,M40_LINE_PATHS);
  assert.equal(verifyM40Model(MODEL),MODEL);assert.equal(Object.isFrozen(MODEL.strips[0]),true);
  assert.equal(IDENTITY.mathSha256.length,64);assert.equal(MODEL.operatorLaw.providerPrivateRngVerified,false);
  for(const strip of MODEL.strips)assert.deepEqual(SYMBOLS.map(s=>strip.filter(v=>v===s).length),[4,3,3,3,3,3,3,2]);
  assert.equal(new Set(MODEL.strips.map(JSON.stringify)).size,5);
});
test('exact return derives independently from every8^5 symbol sequence and uniform stop counts',()=>{
  let weightedAward=0n;const counts=[4,3,3,3,3,3,3,2],sequence=[];
  function visit(column,weight){if(column===5){let match=1;while(match<5&&sequence[match]===sequence[0])match++;if(match>=3)weightedAward+=weight*BigInt(COEFFICIENTS[sequence[0]][match-3]);return;}for(let s=0;s<8;s++){sequence[column]=s;visit(column+1,weight*BigInt(counts[s]));}}
  visit(0,1n);
  assert.equal(weightedAward*248832n,105685n*24n**5n);
  assert.deepEqual(LAW_AUDIT.theoreticalReturn,{numerator:'4333085',denominator:'4478976'});
  assert.deepEqual(LAW_AUDIT.expectedWheelMultiplier,{numerator:'41',denominator:'18'});
  assert.ok(LAW_AUDIT.theoreticalReturnPercent>=96&&LAW_AUDIT.theoreticalReturnPercent<=98);
  assert.ok(Number(LAW_AUDIT.rejectedCandidateReturn.numerator)/Number(LAW_AUDIT.rejectedCandidateReturn.denominator)>1.4);
});
test('visible maximum2500x needs no clipping, bonus or foreign wild symbol',()=>{
  const allSeven=Array.from({length:4},()=>Array(5).fill('seven'));
  const result=evaluateM40(allSeven,'0.40',5);assert.equal(result.winMinor,100000n);assert.equal(result.winLines.length,40);
  assert.throws(()=>evaluateM40(allSeven,'0.41',5),/GAME_BET_OR_TOKEN_INVALID/);
  assert.throws(()=>evaluateM40(Array.from({length:4},()=>Array(5).fill('wild')),'0.40',5),/M40_INVALID_OUTCOME/);
});
test('masked rejection sampling rejects out-of-bound bytes instead of modulo folding',()=>{
  const calls=[],values=[31,24,23];const index=createSecureIndex({fixtureEntropy:n=>{calls.push(n);return Uint8Array.of(values.shift());}});
  assert.equal(index(24),23);assert.equal(calls.length,3);
  assert.throws(()=>createSecureIndex({fixtureEntropy:()=>Uint8Array.of(31)})(24),/M40_ENTROPY_REJECTION_LIMIT/);
  assert.throws(()=>createSecureIndex({fixtureEntropy:()=>new Uint8Array(0)})(24),/M40_ENTROPY_BYTES_INVALID/);
});
test('real CSPRNG samples stay within the complete model and exact public quote',()=>{
  const sample=createM40Sampler();for(let i=0;i<30;i++){
    const result=sample({bet:'0.40'}),win=BigInt(result.finalWin.replace('.',''));
    const wallet={currency:'ETB',balanceBefore:'100000.00',chargedStake:'0.40',finalWin:result.finalWin,balanceAfter:String((10000000n-40n+win)/100n)+'.'+String((10000000n-40n+win)%100n).padStart(2,'0')};
    Object.assign(result,wallet,{walletReceipt:wallet});assert.equal(verifyM40Receipt(result,MODEL,'0.40'),result);
  }
});
test('a deterministic winning fixture passes the existing complete receipt verifier',()=>{
  const result=roundFromStops({bet:'0.40',roundId:crypto.randomUUID(),stops:winningStops,wheel:1});
  const wallet={currency:'ETB',balanceBefore:'100.00',chargedStake:'0.40',finalWin:'7.20',balanceAfter:'106.80'};
  Object.assign(result,wallet,{walletReceipt:wallet});assert.equal(verifyM40Receipt(result,MODEL,'0.40'),result);
});
