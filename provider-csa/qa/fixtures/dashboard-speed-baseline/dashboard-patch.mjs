// Patch only the existing Player catalogue presentation. Game links, detail
// dialog, account/session handling and financial routes remain unchanged.
const IMPORT="import {games, CATALOG_RELEASE} from './catalog-data.mjs';";
const SOURCE_MARKER='// CSA_EXISTING_DASHBOARD_R3';
const DATA_IMPORT=`import {createDashboard} from '/csa-assets-r3/dashboard-r3.mjs';
${SOURCE_MARKER}
const CATALOG_RELEASE='csa-original-studios-r3';
const dashboardStyle=document.createElement('link');dashboardStyle.rel='stylesheet';dashboardStyle.href='/csa-assets-r3/dashboard-r3.css';dashboardStyle.dataset.csaDashboard='r3';document.head.append(dashboardStyle);
document.documentElement.classList.add('csa-dashboard-r3');
let providerGames=[],catalogueLoadError=false;
try{
 const response=await fetch('/api/csa/dashboard-catalog',{credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(20000)});
 if(!response.ok)throw Error('catalogue unavailable');
 const data=await response.json();providerGames=(Array.isArray(data)?data:data.games||[]).filter(game=>game&&typeof game.id==='string'&&/^csa_[A-Za-z0-9_-]+$/.test(game.id)&&typeof game.title==='string'&&game.title.trim()&&game.accountPath==='/games/'+game.id).map(game=>({...game,group:'all',symbols:[],cover:game.landscape||game.cover}));
}catch{catalogueLoadError=true;}
const providerIds=new Set();
const games=providerGames.filter(game=>{if(providerIds.has(game.id))return false;providerIds.add(game.id);return true;});`;
function replaceOnce(source,anchor,replacement){
 const at=source.indexOf(anchor);
 if(at<0||source.indexOf(anchor,at+anchor.length)>=0)throw Error('CSA_DASHBOARD_SOURCE_ANCHOR_CHANGED');
 return source.slice(0,at)+replacement+source.slice(at+anchor.length);
}
function replaceBetween(source,start,end,replacement){
 const at=source.indexOf(start),to=source.indexOf(end,at+start.length);
 if(at<0||to<0||source.indexOf(start,at+start.length)>=0||source.indexOf(end,to+end.length)>=0)throw Error('CSA_DASHBOARD_SOURCE_ANCHOR_CHANGED');
 return source.slice(0,at)+replacement+source.slice(to);
}
export function patchDashboardSource(source){
 if(typeof source!=='string'||source.includes(SOURCE_MARKER))throw Error('CSA_DASHBOARD_SOURCE_INVALID');
 let result=replaceOnce(source,IMPORT,DATA_IMPORT);
 result=replaceOnce(result,'let favorites=readFavorites();','let favorites=readFavorites();\nlet dashboard=null;');
 result=replaceOnce(result,'document.head.append(style);','document.head.append(style,dashboardStyle);');
 result=replaceBetween(result,'function selectedGames(){','function reconcile(){',`function selectedGames(){return dashboard?.selectedGames()||[];}
function render(){dashboard?.render();}
function createCatalogue(){
 dashboard?.dispose();
 dashboard=createDashboard({games,createCard:cardFor,openDetails,getFavorites:()=>favorites,source:CATALOG_RELEASE,loadError:catalogueLoadError});
 return dashboard.element;
}
`);
 result=replaceOnce(result,'style.remove();root?.remove();shortcut?.remove();','style.remove();dashboardStyle.remove();dashboard?.dispose();root?.remove();shortcut?.remove();');
 return result;
}
