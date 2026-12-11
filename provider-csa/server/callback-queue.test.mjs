import test from 'node:test';
import assert from 'node:assert/strict';
import {createCallbackQueue} from './callback-queue.mjs';

test('one Player cannot occupy all callback connections; its deliveries stay ordered',async()=>{
  const queue=createCallbackQueue({concurrency:2});
  let release,activeA=0,peakA=0;
  const held=new Promise(resolve=>{release=resolve;}),order=[];
  const a=Array.from({length:160},(_,n)=>queue.run('player-a',async()=>{
    peakA=Math.max(peakA,++activeA);
    if(n===0)await held;
    order.push(n);activeA--;return n;
  }));
  assert.equal(await queue.run('player-b',()=> 'independent'),'independent');
  assert.equal(queue.stats().rejected,0);
  release();assert.deepEqual(await Promise.all(a),Array.from({length:160},(_,n)=>n));
  assert.deepEqual(order,Array.from({length:160},(_,n)=>n));assert.equal(peakA,1);
});

test('ready Players take turns when all callback connections are occupied',async()=>{
  const queue=createCallbackQueue({concurrency:1});
  let release;const held=new Promise(resolve=>{release=resolve;}),order=[];
  const a=[0,1,2].map(n=>queue.run('a',async()=>{if(n===0)await held;order.push('a'+n);}));
  const b=queue.run('b',()=>order.push('b'));
  release();await Promise.all([...a,b]);assert.deepEqual(order,['a0','b','a1','a2']);
});

test('an actual handler failure is preserved and does not stall another delivery',async()=>{
  const queue=createCallbackQueue({concurrency:2}),error=Error('ACTUAL_DATABASE_FAILURE');
  const failed=queue.run('a',()=>{throw error;});
  const next=queue.run('a',()=> 'next');
  await assert.rejects(failed,e=>e===error);assert.equal(await next,'next');
});

test('waiting for capacity does not invent a timeout or run an operation twice',async()=>{
  const queue=createCallbackQueue({concurrency:1});let calls=0,release;
  const held=new Promise(resolve=>{release=resolve;});
  const a=queue.run('a',()=>held),b=queue.run('b',()=>++calls);
  await new Promise(resolve=>setTimeout(resolve,35));assert.equal(calls,0);
  release();await a;assert.equal(await b,1);assert.equal(calls,1);
  assert.equal(queue.stats().timedOut,0);
});
