import test from 'node:test';
import assert from 'node:assert/strict';
import {settlementWakeups} from './settlement-wakeup.mjs';
import {createWalletWakeups} from './wallet-lock-admission.mjs';

test('a completed job wakes only matching readers, without supplying an outcome',async()=>{
 const q=settlementWakeups(),seen=[];
 const next=id=>q.wait(id,2000).then(value=>{assert.equal(value,undefined);seen.push(id)});
 const jobs=['A','B','A'].map(next);
 q.notify('A');q.notify('A');
 await Promise.resolve();
 assert.deepEqual(seen,['A','A']);
 q.close();await Promise.all(jobs);
 assert.deepEqual(seen,['A','A','B']);
});
test('other replicas and already finished jobs retain their bounded poll',async()=>{
 const q=settlementWakeups();
 q.notify('x');
 await q.wait('x',2);
 q.notify('x');q.close();
});
test('a blocked player does not consume the only wakeup for the shared wallet',async()=>{
 const q=createWalletWakeups(),house=['house'],player=['a'],order=[];
 q.acquired(house);
 const a=q.wait(house,500,['house','a']).then(()=>order.push('a'));
 const b=q.wait(house,500,['house','b']).then(()=>order.push('b'));
 q.acquired(player);
 q.released(house);
 await Promise.resolve();
 assert.deepEqual(order,['b']);
 q.released(player);
 await Promise.resolve();
 assert.deepEqual(order,['b','a']);
 await Promise.all([a,b]);
});
