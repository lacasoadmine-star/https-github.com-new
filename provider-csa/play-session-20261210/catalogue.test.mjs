import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import test from 'node:test';
import {lobbyPage as baseline} from '../releases/video-stability-20261209/catalogue.mjs';

const {lobbyPage,findOfficialGame}=await import(pathToFileURL(join(process.env.CSA_PLAY_FIXTURE_MODULE_DIR,'catalogue.mjs')));
const snapshot=JSON.parse(await readFile(new URL('../catalog-snapshot.json',import.meta.url)));
// The account still retains the studio's upstream demo capability internally.
function expectedEtbPage(snapshot,url){
  const page=baseline(snapshot,url);
  for(const key of ['games','hero','featured'])page[key]=page[key].map(game=>({...game,demo:false}));
  return page;
}
test('every account catalogue page retains exact order, game identity and Play route',()=>{
  const seen=new Set();
  for(let offset=0;offset<snapshot.games.length;offset+=48){
    const u=new URL('https://example.test/?filter=all&category=all&offset='+offset);
    const page=lobbyPage(snapshot,u);
    assert.deepEqual(page,expectedEtbPage(snapshot,u));
    for(const row of page.games){
      const id=row.providerGameId;
      assert.equal(row.accountPath,'/games/csa_'+id);
      assert.equal(findOfficialGame(snapshot,id).name.trim(),row.title);
      assert(!seen.has(id));seen.add(id);
    }
  }
  assert.equal(seen.size,snapshot.games.length);
});
test('search, studio, category and personal collections retain the same selection',()=>{
  for(const q of ['q=Multihot5','type=blackjack','filter=featured','filter=new','studio=smartsoft&category=slots','filter=favorites&ids=csa_58069,csa_gone']){
    const u=new URL('https://example.test/?'+q);assert.deepEqual(lobbyPage(snapshot,u),expectedEtbPage(snapshot,u));
  }
});

test('dashboard catalogue modules do not offer the full list or CSV',async()=>{
  const {assets}=await import(pathToFileURL(join(process.env.CSA_PLAY_FIXTURE_MODULE_DIR,'assets.mjs')));
  for(const name of ['dashboard-catalogue.mjs','catalogue-controls.mjs','catalogue-play.mjs']){
    assert.doesNotMatch(assets[name].body,/Full catalogue|catalogue-directory\.html|Download ETB games/i);
  }
});

test('the original directory keeps its membership when the studio adds new IDs',async()=>{
  const {directoryRows}=await import(pathToFileURL(join(process.env.CSA_PLAY_FIXTURE_MODULE_DIR,'directory.mjs')));
  const active={games:[{game_id:'new',name:'New title',studio:'studio',demo:true},{game_id:'old',name:'Updated',studio:'studio',demo:false}]};
  const rows=directoryRows(active,[{id:'old',title:'Old name',studio:'studio'},{id:'gone',title:'Removed',studio:'studio'}]);
  assert.deepEqual(rows.map(g=>[g.id,g.title,g.play]),[
    ['old','Updated','/games/csa_old'],['gone','Removed','']
  ]);
});

test('an archived bookmark can offer a clearly identified current listing only on an unambiguous studio match',async()=>{
 const {directoryRows}=await import(pathToFileURL(join(process.env.CSA_PLAY_FIXTURE_MODULE_DIR,'directory.mjs')));
 const images={square:'https://studio/s',portrait:'https://studio/p',landscape:'https://studio/l'};
 const archive={id:'old',title:'Title',studio:'Studio',studioCode:'studio',category:'slots',images,mobile:true};
 const current={game_id:'new',name:'Title',studio:'studio',category:'slots',images,mobile:true};
 const row=games=>directoryRows({games},[archive])[0];
 assert.deepEqual([row([current]).listing,row([current]).play],['new','/games/csa_new']);
 for(const variants of [[current,{...current,game_id:'other'}],[{...current,studio:'another'}],
    [{...current,images:{...images,portrait:'https://studio/other'}}],[{...current,category:'live'}],[{...current,mobile:false}],[]]){
   assert.equal(row(variants).play,'');assert.equal(row(variants).listing,null);
 }
});
