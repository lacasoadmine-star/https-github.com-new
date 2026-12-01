import test from 'node:test';
import assert from 'node:assert/strict';
import {createM40Autoplay,M40_AUTO_COUNTS} from '../multi-hot-40/autoplay.mjs';
const flush=()=>new Promise(resolve=>setImmediate(resolve));
function fixture(){
 const document=new EventTarget();document.visibilityState='visible';document.hasFocus=()=>true;
 let phase='READY',bet='0.40',lastRound=null,balance='100.00',owner='account-a',spins=0;
 const rounds={snapshot:()=>({phase,bet,lastRound}),async spin(){spins++;phase='PRESENTING';return true;}};
 const auto=createM40Autoplay({rounds,document,readAccount:async()=>({authenticated:true,currency:'ETB',sessionId:owner,balance})});
 return {auto,document,get spins(){return spins;},owner(value){owner=value;},finish({id='round-'+spins,win='0.00',after='99.60'}={}){balance=after;phase='READY';lastRound={roundId:id,currency:'ETB',bet,finalWin:win,walletReceipt:{balanceAfter:after}};auto.observe(rounds.snapshot());},observe(){auto.observe(rounds.snapshot());}};
}
test('native count/default policy and presentation gate create one ordinary round at a time',async()=>{
 assert.deepEqual(M40_AUTO_COUNTS,[25,50,100,500,1000]);const f=fixture();await f.auto.start();await flush();assert.equal(f.spins,1);assert.equal(f.auto.snapshot().remaining,100);
 f.observe();await flush();assert.equal(f.spins,1);f.finish();await flush();assert.equal(f.spins,2);assert.equal(f.auto.snapshot().remaining,99);
 f.observe();await flush();assert.equal(f.spins,2);f.auto.close();
});
test('win/decrease/increase native thresholds stop on equality after an authoritative receipt',async()=>{
 for(const [option,win,after]of [['winLimitMinor','2.00','101.60'],['lossLimitMinor','0.00','98.00'],['gainLimitMinor','2.40','102.00']]){
  const f=fixture();await f.auto.start({count:25,[option]:'200'});await flush();f.finish({win,after});await flush();assert.equal(f.spins,1);assert.equal(f.auto.snapshot().active,false);f.auto.close();
 }
});
test('an account change and a hidden page cannot trigger the next automatic wager',async()=>{
 const f=fixture();await f.auto.start({count:25});await flush();f.owner('account-b');f.finish();await flush();assert.equal(f.spins,1);assert.equal(f.auto.snapshot().reason,'account-changed');f.auto.close();
 const g=fixture();await g.auto.start({count:25});await flush();g.document.visibilityState='hidden';g.document.dispatchEvent(new Event('visibilitychange'));g.finish();await flush();assert.equal(g.spins,1);assert.equal(g.auto.snapshot().active,false);g.auto.close();
});
test('unsupported counts and malformed limits cannot start AUTO',async()=>{
 const f=fixture();for(const options of [{count:10},{winLimitMinor:'0'},{lossLimitMinor:'2.5'}])await assert.rejects(f.auto.start(options));assert.equal(f.spins,0);f.auto.close();
});
