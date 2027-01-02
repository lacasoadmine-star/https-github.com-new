import test from 'node:test';
import assert from 'node:assert/strict';
import {compareRounds,reviewWindow,inspectMissing} from './round-review.mjs';
const row={currency:'ETB',round_id:'round',game_id:'t',bet:200,win:100,rolled_back:false,ended_at:'2027-01-02 00:14:01'};
const player_id='zplay_'+'a'.repeat(48);
const receipt={player_id,game_id:'t',round_id:'round',stake:'200',credit:'100'};
test('window compares complete ETB histories without assigning outcomes to missing or reversed records',async()=>{
 const same=compareRounds([row],[receipt]);
 assert.equal(same.creditMatch,1);assert.equal(same.stakeMismatch,0);
 assert.equal(compareRounds([row],[{...receipt,game_id:'another'}]).creditShort,1);
 assert.equal(compareRounds([row],[{...receipt,credit:'101'}]).creditOver,1);
 assert.equal(compareRounds([row],[{...receipt,reversal:true}]).wins,0);
 assert.equal(compareRounds([{...row,ended_at:null}],[]).unresolved,1);
 assert.equal(compareRounds([{...row,currency:'USD'}],[]).invalid,1);
 const pool={query:async sql=>{assert.match(sql,/^SELECT /);return {rows:[receipt]}}};
 const logs=[],opts={log:e=>logs.push(e),now:()=>Date.parse('2027-01-02T01:23:00Z'),read:async(_,method,path)=>{
  assert.equal(method,'GET');assert(path.includes(player_id+'/rounds?currency=ETB'));
  return {player_id,total:1,rounds:[row]};
 }};
 await reviewWindow(pool,{},opts);
 assert.equal(logs[0].creditMatch,1);assert.equal(logs.length,1);
 await reviewWindow(pool,{},{...opts,now:()=>Date.parse('2027-01-05T01:23:00Z')});
 assert.equal(logs.length,1);
 await reviewWindow(pool,{},{...opts,read:async()=>({player_id:'foreign',total:1,rounds:[row]})});
 assert.equal(logs[1].errors,1);assert(!JSON.stringify(logs).includes(player_id));
});
test('sampled classification never logs an account, transaction, amount or arbitrary upstream data',async()=>{
 const logs=[],inspect=inspectMissing({query:async()=>({rows:[{mapped:true}]})},{},{
  read:async()=>{throw Error('sensitive')},log:e=>logs.push(e)});
 const m={player_id,transaction_id:'tx-not-for-logs',game_id:'t',round_id:'round',amount:123456};
 await Promise.all([inspect(m),inspect(m)]);
 assert.deepEqual(logs,[{event:'sw_unlinked_review',mapped:true,deferred:true}]);
});
