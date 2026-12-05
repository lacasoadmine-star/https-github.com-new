import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';
import {patchDashboardSource} from '../dashboard-patch.mjs';
const original=await readFile(new URL('./fixtures/existing-lobby.mjs',import.meta.url),'utf8');
const segment=(s,start,end)=>s.slice(s.indexOf(start),s.indexOf(end,s.indexOf(start)));
test('keeps original card, detail, preference actions, Play links and route admission exact',()=>{
 const patched=patchDashboardSource(original),retained=patched.replace("\n dialog.dataset.cardLayout=document.getElementById(rootId)?.dataset.cardLayout||'landscape';",'').replace('sheetScroll={x:scrollX,y:scrollY};','').replace('preferences.append(createLikeButton(game),favoriteButton(game));','preferences.append(category,favoriteButton(game));').replace('if(account){preparePlayLink(account);','if(account){');
 for(const[start,end]of[['function cardFor(game){','function selectedGames(){'],['function openDetails(game,opener){','function detailButton('],['function linkFor(game,path,label,className){','function artwork(game){'],['function favoriteButton(game){','function finishClose(']])assert.equal(segment(retained,start,end).replace("saved?'Saved':'Save'","saved?'La kaydiyey':'Kaydi'").replace("saved?'Remove favourite':'Add favourite'","saved?'Ka saar kuwa la kaydiyey':'Ku dar kuwa la kaydiyey'").replace('Close game details','Xidh faahfaahinta ciyaarta'),segment(original,start,end));
 assert.doesNotMatch(patched,/dashboard-catalog|catalogueLoadError|retainedGames|\.\/catalog-data\.mjs|window\.open|provider-games|csa-studio-entry/);
 assert.match(patched,/const games=\[\]/);assert.match(patched,/createDashboard\(\{createCard:cardFor/);assert.match(patched,/slice\(0,500\)/);
 assert.match(patched,/csa-assets-r3\/dashboard-r3\.css\?v=dashboard-clean-20261205-r1/);assert.match(patched,/csa-assets-r3\/dashboard-r3\.mjs\?v=dashboard-clean-20261205-r1/);assert.match(patched,/document.head.append\(style,dashboardStyle\)/);
});
test('source drift, duplicate anchors and repeated application fail closed',()=>{
 assert.throws(()=>patchDashboardSource(original.replace('let favorites=readFavorites();','let favorites=new Set();')),/ANCHOR_CHANGED/);
 assert.throws(()=>patchDashboardSource(original+'\nlet favorites=readFavorites();'),/ANCHOR_CHANGED/);
 assert.throws(()=>patchDashboardSource(original.replace('knownIds.has(id)','unknownIds.has(id)')),/ANCHOR_CHANGED/);
 assert.throws(()=>patchDashboardSource(patchDashboardSource(original)),/SOURCE_INVALID/);
});
test('module does not wait for the full catalogue or persist any account state',async()=>{
 const source=await readFile(new URL('../client/dashboard-r3.mjs',import.meta.url),'utf8');
 assert.match(source,/\/api\/csa\/lobby\?/);assert.doesNotMatch(source,/\/api\/(?:me|history|machine-session|csa\/launch|csa\/wallet|csa\/dashboard-catalog)/);
 assert.match(source,/CACHE_MAX=6/);assert.match(source,/CACHE_BYTES=480000/);assert.match(source,/credentials:'omit'/);assert.match(source,/controller\?\.abort/);
 const patched=patchDashboardSource(original);assert.doesNotMatch(patched,/await fetch/);assert.match(patched,/dashboard\?\.dispose/);
});

test('home and catalogue omit the local stake and redundant open-list shortcuts', async()=>{
 const {assets}=await import('../assets.mjs');
 const source=await readFile(new URL('../client/dashboard-r3.mjs',import.meta.url),'utf8');
 assert.equal(assets['dashboard-r3.mjs'].body,source);
 assert.doesNotMatch(source,/csa-local-game|Nextwin Local|From 1 ETB|Local man|operations#local-game/i);
 const patched=patchDashboardSource(original);
 assert.doesNotMatch(patched,/zplay-live-shortcut|Fur liiska|main\.prepend\(shortcut\)/);
 assert.match(patched,/if\(new URL\(location.href\)\.searchParams\.get\('view'\)==='games'&&!viewOpened\)viewOpened=openGames\(\)/);
});
