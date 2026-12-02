import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';
import {patchDashboardSource} from '../dashboard-patch.mjs';
const original=await readFile(new URL('./fixtures/existing-lobby.mjs',import.meta.url),'utf8');
const segment=(s,start,end)=>s.slice(s.indexOf(start),s.indexOf(end,s.indexOf(start)));
test('keeps original card, detail, preferences, Play link and source route checks exact',()=>{
 const patched=patchDashboardSource(original);
 for(const[start,end]of[['function cardFor(game){','function selectedGames(){'],['function openDetails(game,opener){','function detailButton('],['function linkFor(game,path,label,className){','function artwork(game){'],['function favoriteButton(game){','function finishClose(']])assert.equal(segment(patched,start,end),segment(original,start,end));
 assert.match(patched,/fetch\('\/api\/csa\/dashboard-catalog'/);assert.match(patched,/const games=providerGames.filter/);
 assert.doesNotMatch(patched,/retainedGames|\.\/catalog-data\.mjs|window\.open|provider-games|csa-studio-entry/);
 assert.match(patched,/csa-assets-r3\/dashboard-r3\.css/);assert.match(patched,/csa-assets-r3\/dashboard-r3\.mjs/);assert.match(patched,/document.head.append\(style,dashboardStyle\)/);
});
test('source drift, duplicate anchors and repeated application fail closed',()=>{
 assert.throws(()=>patchDashboardSource(original.replace('let favorites=readFavorites();','let favorites=new Set();')),/ANCHOR_CHANGED/);
 assert.throws(()=>patchDashboardSource(original+'\nlet favorites=readFavorites();'),/ANCHOR_CHANGED/);
 assert.throws(()=>patchDashboardSource(patchDashboardSource(original)),/SOURCE_INVALID/);
});
test('does not restore old games on provider errors and deduplicates admitted same-site routes',()=>{
 const patched=patchDashboardSource(original);assert.match(patched,/catch\{catalogueLoadError=true;\}/);assert.match(patched,/accountPath==='\/games\/'\+game.id/);assert.match(patched,/providerIds.has\(game.id\)/);assert.match(patched,/dashboard\?\.dispose/);
});
