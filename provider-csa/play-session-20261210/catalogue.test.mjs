import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import test from 'node:test';
import {lobbyPage as baseline} from '../releases/video-stability-20261209/catalogue.mjs';

const {lobbyPage,findOfficialGame}=await import(pathToFileURL(join(process.env.CSA_PLAY_FIXTURE_MODULE_DIR,'catalogue.mjs')));
const snapshot=JSON.parse(await readFile(new URL('../catalog-snapshot.json',import.meta.url)));
test('every archived catalogue page retains exact order, game identity and Play route',()=>{
  const seen=new Set();
  for(let offset=0;offset<snapshot.games.length;offset+=48){
    const u=new URL('https://example.test/?filter=all&category=all&offset='+offset);
    const page=lobbyPage(snapshot,u);
    assert.deepEqual(page,baseline(snapshot,u));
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
    const u=new URL('https://example.test/?'+q);assert.deepEqual(lobbyPage(snapshot,u),baseline(snapshot,u));
  }
});
