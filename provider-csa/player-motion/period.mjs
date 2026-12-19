// Add the signed lifetime scope to the three existing ranking validators.
// All three keep day and month as separate, independent time windows.
export function addPeriod(modules){
 for(const [name,count] of [['wallet-backend.mjs',2],['worker.mjs',1],['report-read.mjs',1]]){
  const src=modules[name],scope="['day','month'].includes(period)";
  if(src.split(scope).length!==count+1)throw Error('Ranking validator drift: '+name);
  modules[name]=src.replaceAll(scope,"['day','month','all'].includes(period)");
 }
 const backend='wallet-backend.mjs';
 const edits=[
  ['now()-recorded>=90000',"now()-recorded>=(period==='all'?600000:90000)"],
  ['entry.until=recorded+90000',"entry.until=recorded+(period==='all'?600000:90000)"],
  ['entry.next=recorded+',"entry.next=period==='all'?now()+60000:recorded+"]
 ];
 for(const [before,after] of edits){
  if(modules[backend].split(before).length!==2)throw Error('Time boundary drift');
  modules[backend]=modules[backend].replace(before,after);
 }
 const needle="!['biggest','recent'].includes(order)";
 if(modules['worker.mjs'].split(needle).length!==2)throw Error('Order validator drift');
 modules['worker.mjs']=modules['worker.mjs'].replace(needle,"(period==='all'&&order!=='biggest')||"+needle);
}
