// Public ETB schedule for a single Addis Ababa calendar day.
// The place is the order of the award, independent of the provider result.
export const prizePool=300000, places=1000, dayMs=86400000;
export const extras=[
 [15000,[1]],[11000,[14]],[8000,[59]],[20000,[62]],
 [5000,[2,3]],[3000,[4,42,102,151]],
 [2000,[55,56,57,58,60,61,193,217,306,546,553,579,710]],
 [2200,[979]],[800,[812]]
];
const pool=Array(places).fill(200);
for(const [value,indices] of extras)for(const i of indices){
 if(pool[i-1]!==200)throw Error('DUPLICATE_PLACE');
 pool[i-1]=value;
}
export const awards=[...new Set(pool)].sort((a,b)=>b-a).map(v=>[v,pool.filter(p=>p===v).length]);
if(pool.length!==places||pool.reduce((a,b)=>a+b,0)!==prizePool)throw Error('INVALID_DAILY_POOL');
export function slotAmount(day,slot){
 if(!Number.isSafeInteger(slot)||slot<1||slot>places)throw Error('INVALID_SLOT');
 return pool[slot-1];
}
export const prizeTable=Object.freeze(pool.slice());
export function openSlots(start,at){
 return Math.max(0,Math.min(places,Math.floor((at-start)*places/dayMs)+1));
}
// Award order is the first verified winning round, separate from current
// leaderboard position. Late arrivals can use any previously opened slot.
// All paid wins follow the same rules, regardless of deposit size.
export function allocations(rows,start,at){
 const slots=openSlots(start,at),chosen=new Map();
 const queue=rows.filter(r=>r.score>0).sort((a,b)=>+a.first_win-+b.first_win||
   (a.user_id<b.user_id?-1:a.user_id>b.user_id?1:0));
 let total=0;
 for(const next of queue){
  const slot=chosen.size+1;
  if(slot>slots)break;
  if(chosen.has(next.user_id))continue;
  const amount=slotAmount(start,slot);
  chosen.set(next.user_id,{amount,slot});
  total+=amount;
 }
 return {chosen,total,slots};
}
