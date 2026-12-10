import{ProviderError}from'./api.mjs';
// Coalesce public catalogue reads per binding/isolate. Never cache sessions or balances.
const snapshots=new WeakMap();
export function invalidateCatalogue(binding){if(binding&&typeof binding==='object')snapshots.delete(binding);}
function catalogueReadFailure(error){
 const message=typeof error?.message==='string'?error.message:'';
 if(error?.name==='AbortError'||/cancelled|canceled|client disconnected/i.test(message))return{cause:'cancelled',retry:false};
 if(error?.name==='TimeoutError'||/network connection lost|network error|^internal error\b/i.test(message))return{cause:'transient_transport',retry:true};
 const status=/\bKV GET failed:\s*(\d{3})\b/i.exec(message)?.[1];
 if(status==='429')return{cause:'kv_rate_limit',retry:true};
 if(['500','502','503','504'].includes(status))return{cause:'kv_service_error',retry:true};
 return{cause:status?'kv_read_refused':'unclassified',retry:false};
}
export async function readCatalogue(env,{pause=ms=>new Promise(resolve=>setTimeout(resolve,ms)),log=record=>console.warn(record)}={}){
 const binding=env.SSG_OFFICIAL_REFERENCES;if(!binding||typeof binding.get!=='function')throw new ProviderError('CATALOGUE_UNAVAILABLE',503);
 const now=Date.now(),cached=snapshots.get(binding);if(cached&&now<cached.until)return cached.promise;
 const promise=(async()=>{
  let value;
  for(let attempt=1;attempt<=2;attempt++){
   try{value=await binding.get('csa/catalog-v1',{type:'json'});break;}
   catch(error){const failure=catalogueReadFailure(error),retry=failure.retry&&attempt===1;
    try{log({event:'csa_catalogue_read_failure',cause:failure.cause,attempt,retry});}catch{}
    if(!retry)throw error;await pause(25);
   }
  }
  if(!value?.games?.length)throw new ProviderError('CATALOGUE_UNAVAILABLE',503);return value;
 })();
 snapshots.set(binding,{promise,until:now+60000});try{return await promise;}catch(error){if(snapshots.get(binding)?.promise===promise)snapshots.delete(binding);throw error;}
}
// Only immutable public catalogue snapshots enter this cache; no users, sessions or balances.
const officialGameIndices=new WeakMap();
export function findOfficialGame(c,gameId){
 let index=officialGameIndices.get(c);
 if(!index){index=new Map();for(const game of c.games)if(!index.has(game.game_id))index.set(game.game_id,game);officialGameIndices.set(c,index);}
 return index.get(gameId);
}
// IDs are admitted by findOfficialGame or the retained server route expression before use.
export function officialGamePath(gameId){return '/games/csa_'+gameId;}
export function gameArtwork(g,value){
 const images=g.images||{};
 if(value||images.landscape||images.square||images.portrait)return value;
 try{const logo=new URL(g.studio_logo);if(logo.protocol==='https:'&&!logo.username&&!logo.password)return g.studio_logo;}catch{}
 return value;
}
export function gameDto(g){
 const images=g.images||{};return{id:'csa_'+g.game_id,title:g.name.trim(),edition:g.studio_name||g.studio,category:g.category,group:'all',status:'available',accountPath:officialGamePath(g.game_id),cover:gameArtwork(g,images.landscape||images.square||images.portrait||''),portrait:gameArtwork(g,images.portrait||images.square||images.landscape||''),symbols:[],hue:145,studio:g.studio,providerGameId:g.game_id,featured:g.featured===true,new:g.new===true,mobile:g.mobile===true,demo:false};
}
const indices=new WeakMap();
function indexFor(c){
 if(indices.has(c))return indices.get(c);const studios=new Map(),categories=new Map(),ids=new Map();
 const rows=c.games.map(g=>{const dto=gameDto(g);ids.set(dto.id,dto);let row=studios.get(g.studio);if(!row){row={studio:g.studio,name:g.studio_name||g.studio,games:0};studios.set(g.studio,row);}row.games++;categories.set(g.category,(categories.get(g.category)||0)+1);return{g,dto,search:(g.game_id+' '+g.name+' '+(g.studio_name||g.studio)).normalize('NFKC').toLocaleLowerCase()};});
 const clean=s=>s.toLowerCase().replace(/[^a-z0-9]/g,'');
 const representative=cat=>{const same=rows.filter(r=>r.dto.category===cat),wanted=cat==='crash'?['jetx','aviator']:cat==='slots'?['multihot5','foxyhot20']:[];return wanted.map(name=>same.find(r=>clean(r.dto.title)===name)).find(Boolean)?.dto||same[0]?.dto;};
 const categoryRows=[...categories].map(([id,count])=>({id,count})),smartPicks=['jetx','multihot5','foxyhot20','burningice40'].map(name=>rows.find(r=>r.dto.studio==='smartsoft'&&clean(r.dto.title)===name)?.dto).filter(Boolean),hero=[...smartPicks,...['crash','slots','live'].map(representative).filter(Boolean)].filter((g,i,all)=>all.findIndex(x=>x.id===g.id)===i).slice(0,3),flagged=[...smartPicks,...rows.filter(r=>r.g.featured===true).map(r=>r.dto)].filter((g,i,all)=>all.findIndex(x=>x.id===g.id)===i).slice(0,12);
 const smart=r=>r.studio.toLowerCase()==='smartsoft'?0:1;const front=['jetx','multihot5','foxyhot20','burningice40'];const rank=r=>r.dto.studio==='smartsoft'?(front.indexOf(clean(r.dto.title))>=0?front.indexOf(clean(r.dto.title)):front.length):100;rows.sort((a,b)=>rank(a)-rank(b)||Number(b.g.featured===true)-Number(a.g.featured===true));
 const index={rows,ids,studios:[...studios.values()].sort((a,b)=>smart(a)-smart(b)||b.games-a.games||a.name.localeCompare(b.name)),categories:categoryRows,hero,featured:flagged.length?flagged:categoryRows.map(r=>representative(r.id)).filter(Boolean)};indices.set(c,index);return index;
}
export function lobbyPage(c,url){
 const index=indexFor(c),q=(url.searchParams.get('q')||'').slice(0,100).normalize('NFKC').toLocaleLowerCase().trim(),studio=(url.searchParams.get('studio')||'').slice(0,100),category=(url.searchParams.get('category')||'').slice(0,100),filter=url.searchParams.get('filter')||'all';
 const type=url.searchParams.get('type')||'';if(type&&!['baccarat','roulette','blackjack','poker','card','christmas'].includes(type))throw new ProviderError('INVALID_CATALOGUE_FILTER',400);
 if(!['all','new','favorites','featured'].includes(filter))throw new ProviderError('INVALID_CATALOGUE_FILTER',400);
 const offered=url.searchParams.get('ids')||'';if(offered.length>16384)throw new ProviderError('TOO_MANY_FAVORITES',400);
 const ids=new Set(offered.split(',').filter(id=>/^csa_[A-Za-z0-9_-]{1,64}$/.test(id)).slice(0,500));
 const n=Number(url.searchParams.get('offset')||0),offset=Number.isSafeInteger(n)&&n>=0?n:0;
 const plain=filter==='all'&&!q&&!type&&(!studio||studio==='all')&&(!category||category==='all');
 const featured=filter==='featured'?new Set(index.featured.map(g=>g.id)):null;
 const selected=plain?index.rows:index.rows.filter(r=>(!type||(type==='blackjack'?/black\s*jack/i.test(r.dto.title):type==='card'?/baccarat|black\s*jack|poker|teen patti|andar bahar|dragon tiger/i.test(r.dto.title):type==='christmas'?/christmas|xmas|santa|reindeer/i.test(r.dto.title):r.dto.title.toLowerCase().includes(type)))&&(filter!=='featured'||featured.has(r.dto.id))&&(!q||r.search.includes(q))&&(!studio||studio==='all'||r.dto.studio===studio)&&(!category||category==='all'||r.dto.category===category)&&(filter!=='new'||r.g.new===true)&&(filter!=='favorites'||ids.has(r.dto.id)));
 return {games:selected.slice(offset,offset+48).map(r=>r.dto),total:selected.length,overallTotal:c.games.length,offset,limit:48,studios:index.studios,categories:index.categories,featured:index.featured,hero:index.hero,updated_at:c.updated_at||null};
}
