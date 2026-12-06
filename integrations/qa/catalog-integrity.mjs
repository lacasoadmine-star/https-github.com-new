// Read-only SUPERWIN catalog audit (no authentication, spins, bets, writes).
// Node 20+: node integrations/qa/catalog-integrity.mjs
// Exhaustive: node integrations/qa/catalog-integrity.mjs --full
const BASE='https://superwinn.net';
const FULL=process.argv.includes('--full');
const CONCURRENCY=4;
const EXPECTED_MIN=11913;

async function getPage(offset){
  const u=new URL('/api/csa/lobby',BASE);
  u.searchParams.set('offset',String(offset));
  u.searchParams.set('filter','all');
  const r=await fetch(u,{method:'GET',headers:{accept:'application/json'},
    signal:AbortSignal.timeout(12000)});
  if(!r.ok)throw Error('HTTP '+r.status+' at offset '+offset);
  return r.json();
}
function assert(ok,msg){if(!ok)throw Error(msg)}
const first=await getPage(0);
const total=Number(first.total),step=Number(first.limit);
assert(Number.isSafeInteger(total)&&total>=EXPECTED_MIN,'Catalog shrank from established baseline');
assert(step===48,'Catalog pagination changed; audit requires review');
const pageCount=Math.ceil(total/step);
const offsets=FULL?Array.from({length:pageCount},(_,i)=>i*step):
[0,48,step*20,step*100,Math.floor(total/(2*step))*step,
 Math.max(0,(pageCount-2)*step),(pageCount-1)*step]
 .filter((x,i,a)=>a.indexOf(x)===i);
let cursor=0,read=0;
const unique=new Set(),duplicate=new Set(),issues=[];
async function worker(){
 while(cursor<offsets.length){
  const offset=offsets[cursor++];
  try{
   const page=offset===0?first:await getPage(offset);
   assert(Number(page.total)===total,'Total drift at offset '+offset);
   const games=page.games||[];
   assert(games.length===Math.min(step,total-offset),'Page size mismatch at '+offset);
   read+=games.length;
   for(const game of games){
    if(typeof game.id!=='string'||!/^csa_\d+$/.test(game.id)||
       game.accountPath!=='/games/'+game.id||
       typeof game.title!=='string'||!game.title.trim()){
      issues.push({offset,id:game.id||null,issue:'Invalid ID, link or title'});
    }
    if(unique.has(game.id))duplicate.add(game.id);
    unique.add(game.id);
   }
  }catch(error){issues.push({offset,issue:String(error).slice(0,250)})}
 }
}
await Promise.all(Array.from({length:CONCURRENCY},()=>worker()));
const result={
 mode:FULL?'full':'sample',source:BASE,
 total,pages:pageCount,checkedPages:offsets.length,checkedGames:read,
 uniqueCheckedIds:unique.size,duplicateIdCount:duplicate.size,
 invalidCount:issues.length,issues:issues.slice(0,10)
};
console.log(JSON.stringify(result,null,2));
assert(issues.length===0,'Invalid catalog entries found');
assert(duplicate.size===0,'Duplicate catalog game IDs found');
if(FULL)assert(unique.size===total,'Full audit did not cover all games');
