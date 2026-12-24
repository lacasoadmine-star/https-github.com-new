// Admit read-only work before the original transaction's pool deadline starts.
// Each Player gets a turn. Read and movement admission use separate instances;
// neither instance retries work or changes transaction/receipt behavior.
import {performance} from 'node:perf_hooks';
export class BalanceQueueError extends Error{constructor(code){super(code);this.code=code;}}
export function createFairBalanceQueue({concurrency=16,maxPending=20000,maxWaitMs=5500,maxPendingPerPlayer=2}={}){
 for(const value of [concurrency,maxPending,maxPendingPerPlayer])if(!Number.isSafeInteger(value)||value<1)throw Error('BALANCE_QUEUE_CONFIGURATION');
 // Play can wait for its turn without a separate queue deadline. Capacity
 // and per-Player fairness still apply; other queues retain their defaults.
 if(!Number.isSafeInteger(maxWaitMs)||maxWaitMs<0)throw Error('BALANCE_QUEUE_CONFIGURATION');
 const lanes=new Map(),ready=new Set(),running=new Set();let active=0,pending=0,timedOut=0,rejected=0,peakPending=0,maxWaitObservedMs=0,maxWorkObservedMs=0,maxQueuePlusWorkMs=0;
 function schedule(){
  while(active<concurrency&&ready.size){
   const key=ready.values().next().value;ready.delete(key);
   const lane=lanes.get(key);if(!lane?.length||running.has(key))continue;
   const job=lane.shift();pending--;clearTimeout(job.timer);
   const began=performance.now(),wait=began-job.enqueuedAt;
   if(maxWaitMs>0&&wait>=maxWaitMs){timedOut++;job.reject(new BalanceQueueError('BALANCE_QUEUE_TIMEOUT'));if(lane.length)ready.add(key);else lanes.delete(key);continue;}
   maxWaitObservedMs=Math.max(maxWaitObservedMs,wait);running.add(key);active++;
   Promise.resolve().then(job.operation).then(job.resolve,job.reject).finally(()=>{
    const ended=performance.now();maxWorkObservedMs=Math.max(maxWorkObservedMs,ended-began);maxQueuePlusWorkMs=Math.max(maxQueuePlusWorkMs,ended-job.enqueuedAt);active--;running.delete(key);
    if(lane.length)ready.add(key);else lanes.delete(key);
    schedule();
   });
  }
 }
 function remove(key,job){
  const lane=lanes.get(key),at=lane?.indexOf(job)??-1;if(at<0)return;
  lane.splice(at,1);pending--;
  if(!lane.length&&!running.has(key)){lanes.delete(key);ready.delete(key);}
  timedOut++;job.reject(new BalanceQueueError('BALANCE_QUEUE_TIMEOUT'));
 }
 return Object.freeze({run(key,operation){
  if(typeof key!=='string'||!key||typeof operation!=='function')return Promise.reject(Error('BALANCE_QUEUE_INPUT'));
  const existing=lanes.get(key);if(pending>=maxPending||(existing?.length??0)>=maxPendingPerPlayer){rejected++;return Promise.reject(new BalanceQueueError('BALANCE_QUEUE_FULL'));}
  return new Promise((resolve,reject)=>{
   const lane=existing||[];if(!existing)lanes.set(key,lane);
   const job={operation,resolve,reject,timer:null,enqueuedAt:performance.now()};lane.push(job);pending++;peakPending=Math.max(peakPending,pending);
   if(maxWaitMs>0){job.timer=setTimeout(()=>remove(key,job),maxWaitMs);job.timer.unref?.();}
   if(lane.length===1&&!running.has(key))ready.add(key);schedule();
  });
 },stats(){return{active,pending,players:lanes.size,timedOut,rejected,peakPending,maxWaitObservedMs:Math.ceil(maxWaitObservedMs),maxWorkObservedMs:Math.ceil(maxWorkObservedMs),maxQueuePlusWorkMs:Math.ceil(maxQueuePlusWorkMs)};}});
}
