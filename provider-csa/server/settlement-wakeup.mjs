// Scheduling hints local to this inbox only. No proof, account, amount or
// handler is retained here. A wakeup ALWAYS leads back to the durable read.
export function settlementWakeups(){
 const waiting=new Map();
 function notify(transaction){
  const jobs=waiting.get(transaction);
  if(jobs)for(const wake of jobs)wake();
 }
 function wait(transaction,ms){
  return new Promise(resolve=>{
   let jobs=waiting.get(transaction);
   if(!jobs)waiting.set(transaction,jobs=new Set());
   function wake(){
    if(!jobs.delete(wake))return;
    clearTimeout(timer);
    if(!jobs.size)waiting.delete(transaction);
    resolve();
   }
   const timer=setTimeout(wake,ms);
   jobs.add(wake);
  });
 }
 return {wait,notify,close(){for(const id of waiting.keys())notify(id);}};
}
