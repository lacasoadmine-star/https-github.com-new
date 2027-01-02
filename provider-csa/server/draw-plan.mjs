const HOUR=3600000;
const fail=(code,status=400)=>{throw Object.assign(Error(code),{status,code})};
// Integer cents only. Distribute a fixed pool across ordered bands. Prefer
// familiar denominations, funding at most one partial step for the remainder.
const steps=[200,500,1000,2000,3000,4000,5000,6000,7000,8000,9000,10000,12000,15000,20000,25000,30000].map(n=>n*100);
export function prizeTable(pool,count){
 const top=Math.min(count,500),tail=count-top;
 const minimum=top*800000+tail*20000,maximum=top*3000000+tail*800000;
 if(pool<count)fail('AT_LEAST_ONE_CENT_PER_PLACE');
 if(pool<minimum||pool>maximum){
  // Scale the full prize ladder proportionally, retaining every requested slot.
  const weights=Array.from({length:count},(_,i)=>{
   const levels=i<top?[30000,25000,20000,15000,12000,10000,9000,8000]:[8000,7000,6000,5000,4000,3000,2000,1000,500,200];
   const size=i<top?top:tail,idx=i<top?i:i-top;
   return levels[Math.round(idx*(levels.length-1)/Math.max(1,size-1))];
  });
  const sum=BigInt(weights.reduce((a,b)=>a+b,0));
  const shares=weights.map(w=>1+Number(BigInt(pool-count)*BigInt(w)/sum));
  const rest=pool-shares.reduce((a,b)=>a+b,0);
  for(let i=0;i<rest;i++)shares[i]++;
  return shares;
 }
 const list=Array.from({length:count},(_,i)=>i<top?800000:20000);
 let left=pool-minimum;
 // Spread upgrades across the bands, maintaining the highest awards first.
 const upgrades=[];
 for(let i=0;i<count;i++){
  const lower=i<top?800000:20000,upper=i<top?3000000:800000;
  const levels=steps.filter(n=>n>lower&&n<=upper);
  const fraction=i<top?(i+1)/top:(i-top+1)/tail;
  for(let k=0;k<levels.length;k++)upgrades.push([fraction+(k+1)/levels.length,i,levels[k]]);
 }
 upgrades.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
 for(const [,i,next] of upgrades){
  if(!left)break;
  const step=Math.min(left,next-list[i]);
  list[i]+=step;left-=step;
 }
 if(left||list.some((x,i)=>i&&x>list[i-1]))throw Error('DRAW_TOTAL');
 return list;
}
export function drawPlan(body){
 const {total,places,cycles,period,start}=body;
 if(typeof total!=='string'||!/^\d{1,15}$/.test(total)||Number(total)<=0||body.currency!=='ETB')fail('INVALID_TOTAL');
 if(!Number.isInteger(places)||places<1||places>10000||!Number.isInteger(cycles)||cycles<1||cycles>366||
   !['hour','day'].includes(period)||!(start==='now'||Number.isSafeInteger(start)))fail('INVALID_SCHEDULE');
 const duration=period==='hour'?HOUR:24*HOUR;
 const pool=Math.floor(Number(total)/cycles);
 const count=places;
 const extra=Number(total)-pool*cycles;
 const prizes=prizeTable(pool,count);

 const second=extra?prizeTable(pool+1,count):prizes;
 return {duration,cycles,total:String(Number(total)),pool,count,extra,prizes,second,spec:{period,places,cycles,total,start}};
}
