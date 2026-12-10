// Patch only the existing Player catalogue presentation. Game links, detail
// dialog, account/session handling and financial routes remain unchanged.
const IMPORT="import {games, CATALOG_RELEASE} from './catalog-data.mjs';";
const SOURCE_MARKER='// CSA_EXISTING_DASHBOARD_R3';
const DATA_IMPORT=`import {createDashboard} from '/csa-assets-r3/catalogue-play.mjs?v=dbfd42ffab571b01';
import {createLikeButton,preparePlayLink} from '/csa-assets-r3/preferences.mjs?v=0ba339243394dc95';
${SOURCE_MARKER}
const CATALOG_RELEASE='csa-original-studios-fast-v1';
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
 for(const [from,to]of [["'Liiska ciyaaraha'","'Game list'"],["game.category||'Ciyaar'","game.category||'Game'"],["'Diyaarin'","'Unavailable'"],["'Ciyaartan weli diyaar ma aha.'","'This game is currently unavailable.'"],["'Weli lama heli karo'","'Unavailable'"]])if(result.includes(from))result=result.replaceAll(from,to);
 result=replaceOnce(result,"value.filter(id=>typeof id==='string'&&knownIds.has(id))","value.filter(id=>typeof id==='string'&&/^csa_[A-Za-z0-9_-]{1,64}$/.test(id)).slice(0,500)");
 result=replaceOnce(result,'let favorites=readFavorites();','let favorites=readFavorites();\nlet dashboard=null;');
 result=replaceOnce(result,'let sheet=null,openGame=null,sheetOpener=null,previousOverflow=null;','let sheet=null,openGame=null,sheetOpener=null,previousOverflow=null,sheetScroll=null;');
 result=replaceOnce(result,'previousOverflow=document.body.style.overflow;document.body.style.overflow=\'hidden\';','sheetScroll={x:scrollX,y:scrollY};previousOverflow=document.body.style.overflow;document.body.style.overflow=\'hidden\';');
 result=replaceOnce(result,'if(restoreFocus&&game){','if(sheetScroll){const position=sheetScroll;sheetScroll=null;const restore=()=>window.scrollTo({left:position.x,top:position.y,behavior:\'instant\'});restore();requestAnimationFrame(()=>{if(!disposed&&!sheet?.open&&sheetScroll===null)restore();});}\n if(restoreFocus&&game){');
 result=replaceOnce(result,'dialog.dataset.catalogGameId=game.id;dialog.dataset.status=game.status;','dialog.dataset.catalogGameId=game.id;dialog.dataset.status=game.status;\n dialog.dataset.cardLayout=document.getElementById(rootId)?.dataset.cardLayout||\'landscape\';');
 result=replaceOnce(result,'preferences.append(category,favoriteButton(game));','preferences.append(createLikeButton(game),favoriteButton(game));');
 result=replaceOnce(result,"linkFor(game,game.accountPath,'Play Now','restored-sheet-play')","linkFor(game,game.playPath||game.accountPath,'Play · ETB','restored-sheet-play')");
 result=replaceOnce(result,"linkFor(game,game.accountPath,'Play Now','restored-game-account')","linkFor(game,game.playPath||game.accountPath,'Play · ETB','restored-game-account')");
 result=replaceOnce(result,"const link=element('a',className,label);link.href=path;","const link=element('a',className,label);link.href=path;preparePlayLink(link);");
 result=replaceOnce(result,"const actions=element('div','restored-sheet-actions');","if(game.currentGameId){content.append(element('p','csa-current-listing','Current ID '+game.currentGameId));}\n const actions=element('div','restored-sheet-actions');");
 result=replaceOnce(result,'document.head.append(style);','document.head.append(style);');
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
 result=replaceOnce(result,'style.remove();root?.remove();shortcut?.remove();','style.remove();dashboard?.dispose();root?.remove();');
 return result;
}
