import {settlementContext} from './credit-context.mjs';
// Only verified provider callbacks enter this admission queue. Keep one active
// callback per canonical Player and let different Players use the pool together.
// Waiting for capacity is not a wallet error. No money is retried or fabricated.
import {performance} from 'node:perf_hooks';

export function createCallbackQueue({concurrency=16}={}) {
  if(!Number.isSafeInteger(concurrency)||concurrency<1)throw Error('CALLBACK_QUEUE_CONFIGURATION');
  const lanes=new Map(),ready=new Set(),running=new Set();
  let active=0,pending=0,peakPending=0,maxWaitObservedMs=0,maxWorkObservedMs=0,maxQueuePlusWorkMs=0;
  function schedule() {
    while(active<concurrency&&ready.size) {
      const key=ready.values().next().value;ready.delete(key);
      const lane=lanes.get(key);
      if(!lane?.length||running.has(key))continue;
      const job=lane.shift(),began=performance.now();pending--;
      maxWaitObservedMs=Math.max(maxWaitObservedMs,began-job.at);
      running.add(key);active++;
      Promise.resolve().then(job.operation).then(job.resolve,job.reject).finally(()=>{
        const ended=performance.now();
        maxWorkObservedMs=Math.max(maxWorkObservedMs,ended-began);
        maxQueuePlusWorkMs=Math.max(maxQueuePlusWorkMs,ended-job.at);
        active--;running.delete(key);
        if(lane.length)ready.add(key);else lanes.delete(key);
        schedule();
      });
    }
  }
  return Object.freeze({
    run(key,operation) {
      if(typeof key!=='string'||!key||typeof operation!=='function')return Promise.reject(Error('CALLBACK_QUEUE_INPUT'));
      return new Promise((resolve,reject)=>{
        let lane=lanes.get(key);
        if(!lane){lane=[];lanes.set(key,lane);}
        // A release may schedule a different player's task in the previous
        // promise chain. Restore each caller's own authenticated context.
        const credit=settlementContext.getStore();
        lane.push({operation:()=>settlementContext.run(credit,operation),resolve,reject,at:performance.now()});pending++;
        peakPending=Math.max(peakPending,pending);
        if(lane.length===1&&!running.has(key))ready.add(key);
        schedule();
      });
    },
    stats() {return {active,pending,players:lanes.size,peakPending,rejected:0,timedOut:0,
      maxWaitObservedMs:Math.ceil(maxWaitObservedMs),maxWorkObservedMs:Math.ceil(maxWorkObservedMs),
      maxQueuePlusWorkMs:Math.ceil(maxQueuePlusWorkMs)};},
  });
}
