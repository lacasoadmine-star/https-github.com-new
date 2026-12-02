// Extends the existing dashboard catalogue. Its card renderer, detail sheet,
// preferences and Play Now handler remain the original implementation.
const IMPORT="import {games, CATALOG_RELEASE} from './catalog-data.mjs';";
const SOURCE_MARKER='// CSA_EXISTING_DASHBOARD_V1';
const DATA_IMPORT=`import {games as retainedGames, CATALOG_RELEASE} from './catalog-data.mjs';
${SOURCE_MARKER}
let providerGames=[];
try{
 const response=await fetch('/api/csa/dashboard-catalog',{credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(15000)});
 if(response.ok){const data=await response.json();providerGames=(Array.isArray(data)?data:data.games||[]).filter(game=>game&&typeof game.id==='string'&&/^csa_[A-Za-z0-9_-]+$/.test(game.id)&&typeof game.title==='string'&&game.accountPath==='/games/'+game.id).map(game=>({...game,group:'all',symbols:Array.isArray(game.symbols)?game.symbols:[]}));}
}catch{}
const retainedIds=new Set(retainedGames.map(game=>game.id)),providerIds=new Set();
const games=[...retainedGames,...providerGames.filter(game=>{if(retainedIds.has(game.id)||providerIds.has(game.id))return false;providerIds.add(game.id);return true;})];`;

function replaceOnce(source,anchor,replacement){
 const at=source.indexOf(anchor);
 if(at<0||source.indexOf(anchor,at+anchor.length)>=0)throw Error('CSA_DASHBOARD_SOURCE_ANCHOR_CHANGED');
 return source.slice(0,at)+replacement+source.slice(at+anchor.length);
}
export function patchDashboardSource(source){
 if(typeof source!=='string'||source.includes(SOURCE_MARKER))throw Error('CSA_DASHBOARD_SOURCE_INVALID');
 let result=replaceOnce(source,IMPORT,DATA_IMPORT);
 result=replaceOnce(result,'let favorites=readFavorites();','let favorites=readFavorites();\nlet visibleLimit=96;');
 result=replaceOnce(result,"search.addEventListener('input',()=>{query=search.value;render();});","search.addEventListener('input',()=>{query=search.value;visibleLimit=96;render();});");
 result=replaceOnce(result,"button.addEventListener('click',()=>{filter=value;render();});","button.addEventListener('click',()=>{filter=value;visibleLimit=96;render();});");
 result=replaceOnce(result,"section.querySelector('.restored-catalog-grid').replaceChildren(...rows.map(cardFor));",`const grid=section.querySelector('.restored-catalog-grid');
  grid.replaceChildren(...rows.slice(0,visibleLimit).map(cardFor));
  if(rows.length>visibleLimit){
   const more=element('button','restored-game-account','Sii muuji');more.type='button';more.dataset.catalogMore='';more.setAttribute('aria-label','Load more games');
   more.addEventListener('click',()=>{visibleLimit+=96;render();});grid.append(more);
  }`);
 return result;
}
