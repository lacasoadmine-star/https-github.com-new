/**
 * SUPERWIN safe launch readiness audit.
 *
 * Read-only. Never logs in, starts provider sessions, places bets,
 * credits/debits ETB, accesses wallet balances, or mutates a database.
 *
 * Usage: node integrations/qa/studio-readiness.mjs
 * Requires Node 20+ network access to https://superwinn.net.
 *
 * Audits all catalog entries and makes exactly one un-authenticated
 * GET /api/csa/play-context?game_id=... request per studio.
 * A 200 response requiring PLAYER_LOGIN_REQUIRED does not certify
 * an authenticated, funded, licensed real-money game launch.
 */
const HOST='https://superwinn.net';
const CONCURRENCY=4;
const TIMEOUT_MS=12000;
function check(ok,msg){if(!ok)throw new Error(msg)}
async function getJson(path){
  const response=await fetch(HOST+path,{
    method:'GET',
    headers:{accept:'application/json'},
    redirect:'follow',
    signal:AbortSignal.timeout(TIMEOUT_MS)
  });
  check(response.status===200,'Unexpected HTTP '+response.status+' for '+path);
  return response.json();
}
const first=await getJson('/api/csa/lobby?offset=0&filter=all');
const total=Number(first.total),limit=Number(first.limit),studios=first.studios||[];
check(total===11913,'Catalog size changed; review before continuing');
check(limit===48,'Unexpected pagination length');
check(Array.isArray(studios)&&studios.length>0,'Studio list missing');
const expectedByStudio=new Map(studios.map(x=>[x.studio,Number(x.games)]));
const actualByStudio=new Map();
const representative=new Map();
const statuses=new Map();
const ids=new Set(),bad=[],duplicates=new Set(),providerIdsMissing=[];
const offsets=Array.from({length:Math.ceil(total/limit)},(_,n)=>n*limit);
let cursor=0,read=0;
async function catalogWorker(){
  while(cursor<offsets.length){
    const offset=offsets[cursor++];
    try{
      const p=offset===0?first:await getJson('/api/csa/lobby?offset='+offset+'&filter=all');
      check(p.total===total,'Total changed at offset '+offset);
      check(p.games?.length===Math.min(limit,total-offset),'Page size mismatch '+offset);
      for(const g of p.games){
        read++;
        if(!/^csa_\d+$/.test(g.id||'')||
           g.accountPath!=='/games/'+g.id||
           typeof g.title!=='string'||!g.title.trim())
          bad.push({offset,id:g.id,issue:'id/link/title'});
        if(!g.providerGameId)providerIdsMissing.push(g.id);
        if(ids.has(g.id))duplicates.add(g.id);
        ids.add(g.id);
        statuses.set(g.status,(statuses.get(g.status)||0)+1);
        actualByStudio.set(g.studio,(actualByStudio.get(g.studio)||0)+1);
        if(!representative.has(g.studio))representative.set(g.studio,g);
      }
    }catch(e){bad.push({offset,issue:String(e).slice(0,130)})}
  }
}
await Promise.all(Array.from({length:CONCURRENCY},()=>catalogWorker()));
const studioMismatch=studios.filter(x=>actualByStudio.get(x.studio)!==Number(x.games));
const items=[...representative.values()];
const launches=[],ctxError=[];
cursor=0;
async function contextWorker(){
  while(cursor<items.length){
    const game=items[cursor++];
    try{
      const p=await getJson('/api/csa/play-context?game_id='+game.id.replace('csa_',''));
      launches.push({
        studio:game.studio,id:game.id,game_name:p.game_name,
        currency:p.currency,auth:p.authenticated,
        mode:p.launch_mode,reason:p.reason
      });
      if(p.currency!=='ETB'||p.authenticated!==false||
         p.launch_mode!=='blocked'||p.reason!=='PLAYER_LOGIN_REQUIRED')
        ctxError.push({studio:game.studio,id:game.id,issue:'Unexpected guest authorization'});
    }catch(e){ctxError.push({studio:game.studio,id:game.id,error:String(e).slice(0,140)})}
  }
}
await Promise.all(Array.from({length:CONCURRENCY},()=>contextWorker()));
const result={
  audit:'public catalog + guest login-gate (NOT real-money spin verification)',
  checkedPages:offsets.length,expected:total,read,uniqueIds:ids.size,
  studiosAdvertised:studios.length,studiosSeen:actualByStudio.size,
  statuses:Object.fromEntries(statuses),duplicateIds:duplicates.size,
  malformedEntries:bad.length,missingProviderGameIds:providerIdsMissing.length,
  studioCountMismatches:studioMismatch.length,
  guestPlayContexts:launches.length,guestContextErrors:ctxError.length,
  issues:[...bad,...ctxError].slice(0,12)
};
console.log(JSON.stringify(result,null,2));
check(read===total,'Some games not enumerated');
check(ids.size===total&&duplicates.size===0,'IDs not unique');
check(!bad.length&&!providerIdsMissing.length,'Invalid games or provider IDs');
check(!studioMismatch.length,'Studio count mismatch');
check(launches.length===studios.length&&!ctxError.length,'Guest ETB gate mismatch');
