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

test('the public directory and CSV omit all retired IDs',async()=>{
  const {directoryResponse}=await import(pathToFileURL(join(process.env.CSA_PLAY_FIXTURE_MODULE_DIR,'directory.mjs')));
  const retired=snapshot.games[0];
  const active={...snapshot,games:snapshot.games.slice(1,21)};
  const keys=[];
  const env={SSG_OFFICIAL_REFERENCES:{async get(key){keys.push(key);return key==='csa/catalog-v1'?active:snapshot;}}};
  const url='https://example.test/csa-assets-r3/catalogue-directory.html';
  const get=query=>directoryResponse(new Request(url+query),env);
  const html=await(await get('')).text();
  assert.match(html,/20 ETB games/);
  assert.match(html,/Page 1 of 1/);
  assert.doesNotMatch(html,/Play demo|value="demo"/i);
  assert.equal((html.match(/<form class="play"/g)||[]).length,20);
  const removed=await(await get('?q='+retired.game_id)).text();
  assert.match(removed,/No matching games/);
  assert.doesNotMatch(removed,/<form class="play"/);
  const file=await get('?format=csv');assert.match(file.headers.get('content-disposition'),/attachment/);
  const csv=await file.text();
  assert.equal(csv.trim().split('\r\n').length,21);
  assert.equal((csv.match(/,"Available","https:\/\/superwinn\.net\/games\/csa_[a-z0-9_-]+","\/games\/csa_/g)||[]).length,20);
  assert(!csv.includes('"/games/csa_'+retired.game_id+'"'));
  assert.deepEqual(keys,['csa/catalog-v1']);
  assert.match(await(await get('?id='+active.games[0].game_id)).text(),/<form class="play"/);
  const inactive=await get('?id='+retired.game_id);
  assert.equal(inactive.status,404);assert.doesNotMatch(await inactive.text(),/<form class="play"/);
  assert.equal((await get('?id=unknown-id')).status,404);
  assert.deepEqual(keys,['csa/catalog-v1','csa/catalog-before-19273ad-20261209']);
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
