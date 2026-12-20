import assert from 'node:assert/strict';
import {test} from 'node:test';
import {recordedTitle,exactPage,arrangeFirst,alignCatalogue,install} from './game-sheet.mjs';
const game=(id,title)=>({id:'csa_'+id,title,studio:'smartsoft',category:'slots',status:'available',playPath:'/games/csa_'+id,accountPath:'/games/csa_'+id});
const base=game('a','Multihot5'),multi={...base,title:recordedTitle(base)},simba=game('b','Safari Simba');
test('title only, no studio or edition substitution',()=>{
 assert.equal(multi.title,'Multi Hot 5');
 assert.equal(recordedTitle({...base,studio:'other'}),'Multihot5');
 assert.equal(recordedTitle(game('z','Multi Hot 5 Wild')),'Multi Hot 5 Wild');
 assert.equal(recordedTitle(game('f','FoxyHot20')),'Foxy Hot 20');
});
test('both spellings retain original path, variants and filters',()=>{
 const data={offset:0,games:[game('d','Multi Hot 5 Deluxe')],limit:48,featured:[multi],hero:[multi],total:1,overallTotal:100};
 const lookup=(q,filters={})=>exactPage(data,new URLSearchParams({q,filter:'all',...filters}));
 for(const q of ['Multi Hot 5','Multihot5','multi  HOT5']){
  const match=lookup(q); assert.equal(match.total,2);assert.deepEqual(match.games,[multi,...data.games]);assert.equal(match.games[0].playPath,base.playPath);
  assert.equal(exactPage(match,new URLSearchParams({q,filter:'all'})),match);
 }
 for(const f of [{filter:'favorites'},{filter:'new'},{studio:'other'},{category:'crash'},{type:'poker'},{ids:'csa_d'}])assert.equal(lookup('multi hot 5',f),data);
 assert.equal(lookup('Foxy Hot 20'),data);
 assert.equal(lookup('JetX'),data);
});
test('48 to 96 without lost or duplicate games',()=>{
 for(let index of [2,47,48,73,95]){
  const all=Array.from({length:96},(_,i)=>game(i,'Game '+i));all[1]=multi;all[index]=simba;
  const page=all.slice(0,48),next={games:all.slice(48)};
  const {games,carry}=arrangeFirst(page,next);
  assert.equal(games.length,48);assert.deepEqual(games.slice(0,2),[multi,simba]);
  const ids=new Set([...games,carry,...next.games].filter(Boolean).map(g=>g.id));assert.deepEqual(ids,new Set(all.map(g=>g.id)));
 }
 assert.deepEqual(arrangeFirst([simba],null).games,[simba]);
});
test('unrecognized inputs stay original',()=>{
 assert.equal(alignCatalogue('export const other = 1'),'export const other = 1');
 assert.throws(()=>install('other'));
});
