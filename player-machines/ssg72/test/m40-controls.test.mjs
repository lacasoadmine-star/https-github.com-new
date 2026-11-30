import test from 'node:test';
import assert from 'node:assert/strict';
import {createM40RoundControls} from '../multi-hot-40/round-controls.mjs';
const defer=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no});return{promise,resolve,reject};};
function fixture(initial='READY'){
 let phase=initial,spins=0,replays=0,stops=0,presented=0,cancelled=0,closed=false;const wait=defer(),displays=[],errors=[];
 const receipt={roundId:'verified-round',bet:'0.40',finalWin:'1.50',walletReceipt:{balanceBefore:'100.00',chargedStake:'0.40',balanceAfter:'101.10',finalWin:'1.50'}};
 const host={snapshot:()=>({phase,bet:'0.40'}),connect:async()=>host.snapshot(),selectBet:()=>phase==='READY',spin:()=>{spins++;phase='CONFIRMING';return wait.promise;},recover:()=>{replays++;phase='CONFIRMING';return wait.promise;},finishPresentation:id=>{if(phase!=='PRESENTING'||id!==receipt.roundId)return false;phase='READY';return true;},close:()=>{closed=true;phase='CLOSED';}};
 const view={beginSpin:()=>{},setAccount:s=>displays.push(s),accelerate:()=>stops++,present:()=>{phase='PRESENTING';presented++;},cancelRequest:()=>cancelled++,close:()=>{}};
 const controls=createM40RoundControls({host,view,readSession:async()=>({balance:'100.00'}),onError:(e,state)=>errors.push(state)});
 return{controls,wait,receipt,displays,errors,setPhase:p=>phase=p,stats:()=>({spins,replays,stops,presented,cancelled,closed})};
}
test('M40 repeated SPIN during one response accelerates only, then accepts the next round after presentation',async()=>{
 const f=fixture();await f.controls.connect();const first=f.controls.spin();await f.controls.spin();assert.equal(f.controls.selectBet('0.80'),false);
 f.wait.resolve(f.receipt);await first;assert.deepEqual(f.stats(),{spins:1,replays:0,stops:1,presented:1,cancelled:0,closed:false});
 assert.equal(f.displays.at(-1).balance,'99.60');assert.equal(f.controls.presented('other-round'),false);
 assert.equal(f.controls.presented(f.receipt.roundId),true);assert.equal(f.displays.at(-1).balance,'101.10');assert.equal(f.controls.presented(f.receipt.roundId),false);
 assert.equal(f.controls.selectBet('0.80'),true);await f.controls.spin();assert.equal(f.stats().spins,2);
});
test('M40 recovery uses the existing saved round instead of dispatching a fresh wager',async()=>{
 const f=fixture('RECOVERY_REQUIRED');const pending=f.controls.spin();f.wait.resolve(f.receipt);await pending;assert.equal(f.stats().spins,0);assert.equal(f.stats().replays,1);
});
test('an uncertain response preserves recovery and stops unconfirmed animation without inventing a win',async()=>{
 const f=fixture();const pending=f.controls.spin();f.setPhase('RECOVERY_REQUIRED');f.wait.reject(Error('uncertain'));await pending;
 assert.equal(f.stats().cancelled,1);assert.equal(f.stats().presented,0);assert.equal(f.errors[0].recoverable,true);assert.equal(f.displays.length,0);
});
test('closing M40 suppresses a late accepted presentation and account display',async()=>{
 const f=fixture();const pending=f.controls.spin();f.controls.close();f.wait.resolve(f.receipt);await pending;
 assert.equal(f.stats().closed,true);assert.equal(f.stats().presented,0);assert.equal(f.displays.length,0);
});

test('another active game blocks SPIN and permits only explicit saved-request Retry',async()=>{
 const f=fixture('WAITING_FOR_OTHER_GAME');
 assert.equal(await f.controls.spin(),false);assert.equal(f.stats().spins,0);assert.equal(f.stats().replays,0);
 const retry=f.controls.retry();f.wait.resolve(f.receipt);assert.equal(await retry,true);
 assert.equal(f.stats().spins,0);assert.equal(f.stats().replays,1);
});
