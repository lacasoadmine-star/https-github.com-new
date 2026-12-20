import test from 'node:test';
import assert from 'node:assert/strict';
import {createWalletCallbackTiming} from './wallet-callback-timing.mjs';

test('game labels split signed latency without replacing totals or recording player details',()=>{
 const events=[];
 const timing=createWalletCallbackTiming({byGame:true,log:e=>events.push(e)});
 timing.observe('credit',21,true,'A');
 timing.observe('credit',79,true,'A');
 timing.observe('credit',2010,false,'B');
 timing.observe('debit',11,undefined,'A');
 timing.observe('balance',1);
 timing.observe('debit',9,undefined,'invalid/game');
 timing.flush();
 const games=events.filter(e=>e.event==='csa_game_callback_timing');
 assert.equal(events.length,6);
 assert.equal(games.length,3);
 assert.equal(events.find(e=>!e.gameId&&e.kind==='credit').count,3);
 const a=games.find(e=>e.gameId==='A'&&e.kind==='credit');
 assert.deepEqual([a.count,a.positiveOK,a.p50UpperMs,a.p95UpperMs],[2,2,25,79]);
 assert.equal(games.find(e=>e.gameId==='B').overOneSecond,1);
 timing.flush();assert.equal(events.length,6);
});
