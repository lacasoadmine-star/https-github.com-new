// Patch only the existing Player catalogue presentation. Game links, detail
// dialog, account/session handling and financial routes remain unchanged.
const IMPORT="import {games, CATALOG_RELEASE} from './catalog-data.mjs';";
const SOURCE_MARKER='// CSA_EXISTING_DASHBOARD_R3';
const DATA_IMPORT=`import {createDashboard} from '/csa-assets-r3/dashboard-r3.mjs?v=dashboard-clean-20261205-r1';
import {createLikeButton,preparePlayLink} from '/csa-assets-r3/preferences.mjs?v=one-play-20261204-r2';
${SOURCE_MARKER}
const CATALOG_RELEASE='csa-original-studios-fast-v1';
const dashboardStyle=document.createElement('link');dashboardStyle.rel='stylesheet';dashboardStyle.href='/csa-assets-r3/dashboard-r3.css?v=dashboard-clean-20261205-r1';dashboardStyle.dataset.csaDashboard='fast-v1';document.head.append(dashboardStyle);
document.documentElement.classList.add('csa-dashboard-r3');
const games=[];`;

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
 for(const [from,to]of [["saved?'La kaydiyey':'Kaydi'","saved?'Saved':'Save'"],["saved?'Ka saar kuwa la kaydiyey':'Ku dar kuwa la kaydiyey'","saved?'Remove favourite':'Add favourite'"],["Xidh faahfaahinta ciyaarta","Close game details"],["Fur faahfaahinta ${game.title}","Open ${game.title}"]])result=replaceOnce(result,from,to);
 result=replaceOnce(result,"value.filter(id=>typeof id==='string'&&knownIds.has(id))","value.filter(id=>typeof id==='string'&&/^csa_[A-Za-z0-9_-]{1,64}$/.test(id)).slice(0,500)");
 result=replaceOnce(result,'let favorites=readFavorites();','let favorites=readFavorites();\nlet dashboard=null;');
 result=replaceOnce(result,'let sheet=null,openGame=null,sheetOpener=null,previousOverflow=null;','let sheet=null,openGame=null,sheetOpener=null,previousOverflow=null,sheetScroll=null;');
 result=replaceOnce(result,'previousOverflow=document.body.style.overflow;document.body.style.overflow=\'hidden\';','sheetScroll={x:scrollX,y:scrollY};previousOverflow=document.body.style.overflow;document.body.style.overflow=\'hidden\';');
 result=replaceOnce(result,'if(restoreFocus&&game){','if(sheetScroll){const position=sheetScroll;sheetScroll=null;const restore=()=>window.scrollTo({left:position.x,top:position.y,behavior:\'instant\'});restore();requestAnimationFrame(()=>{if(!disposed&&!sheet?.open&&sheetScroll===null)restore();});}\n if(restoreFocus&&game){');
 result=replaceOnce(result,'dialog.dataset.catalogGameId=game.id;dialog.dataset.status=game.status;','dialog.dataset.catalogGameId=game.id;dialog.dataset.status=game.status;\n dialog.dataset.cardLayout=document.getElementById(rootId)?.dataset.cardLayout||\'landscape\';');
 result=replaceOnce(result,'preferences.append(category,favoriteButton(game));','preferences.append(createLikeButton(game),favoriteButton(game));');
 result=replaceOnce(result,"if(account){account.dataset.sheetLaunch='account';", "if(account){preparePlayLink(account);account.dataset.sheetLaunch='account';");
 result=replaceOnce(result,'document.head.append(style);','document.head.append(style,dashboardStyle);');
 result=replaceBetween(result,'function selectedGames(){','function reconcile(){',`function selectedGames(){return dashboard?.selectedGames()||[];}
function render(){dashboard?.render();}
function createCatalogue(){
 dashboard?.dispose();
 dashboard=createDashboard({createCard:cardFor,openDetails,getFavorites:()=>favorites,source:CATALOG_RELEASE});
 return dashboard.element;
}
`);
 // The Games tab already opens the catalogue. Omit the old duplicate link on Home.
 result=replaceBetween(result," const main=document.querySelector('.player-main');\n if(main){\n  const current=main.querySelector('#'+shortcutId);"," if(new URL(location.href).searchParams.get('view')",'');
 result=replaceOnce(result,",shortcutId='zplay-live-shortcut'",'');
 result=replaceOnce(result,',shortcut=null;',';');
 result=replaceOnce(result,'style.remove();root?.remove();shortcut?.remove();','style.remove();dashboardStyle.remove();dashboard?.dispose();root?.remove();');
 return result;
}
