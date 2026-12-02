import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';
import {patchDashboardSource} from '../dashboard-patch.mjs';
const original=await readFile(new URL('./fixtures/existing-lobby.mjs',import.meta.url),'utf8');
const segment=(source,start,end)=>source.slice(source.indexOf(start),source.indexOf(end,source.indexOf(start)));
test('keeps original card, detail sheet, preference and Play link functions exact',()=>{
 const patched=patchDashboardSource(original);
 for(const [start,end]of [['function cardFor(game){','function selectedGames(){'],['function openDetails(game,opener){','function detailButton('],['function linkFor(game,path,label,className){','function artwork(game){'],['function favoriteButton(game){','function finishClose(']])assert.equal(segment(patched,start,end),segment(original,start,end));
 assert.match(patched,/games as retainedGames/);assert.match(patched,/fetch\('\/api\/csa\/dashboard-catalog'/);assert.match(patched,/rows\.slice\(0,visibleLimit\)\.map\(cardFor\)/);assert.match(patched,/visibleLimit\+=96/);
 assert.doesNotMatch(patched,/provider-games|csa-studio-entry|new HTMLRewriter|window\.open/);
});
test('source drift, duplicate anchors and repeated application fail closed',()=>{
 assert.throws(()=>patchDashboardSource(original.replace('let favorites=readFavorites();','let favorites=new Set();')),/ANCHOR_CHANGED/);
 assert.throws(()=>patchDashboardSource(original+'\nlet favorites=readFavorites();'),/ANCHOR_CHANGED/);
 assert.throws(()=>patchDashboardSource(patchDashboardSource(original)),/SOURCE_INVALID/);
});
test('search and filter reset the existing grid page without changing selection logic',()=>{
 const patched=patchDashboardSource(original);
 assert.match(patched,/query=search\.value;visibleLimit=96;render/);assert.match(patched,/filter=value;visibleLimit=96;render/);
 assert.equal(segment(patched,'function selectedGames(){','function render(){'),segment(original,'function selectedGames(){','function render(){'));
});
