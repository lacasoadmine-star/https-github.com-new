import test from 'node:test';import assert from 'node:assert/strict';
import {readCachedWinnerFeed} from '../releases/catalog-withdrawal-20261209/wallet-backend.mjs';
const row={game_id:'enabled',player:'10****003',amount_minor:12345,played_at:'2026-12-09T01:00:00Z'};
const feed=(period='day',extra={})=>Response.json({currency:'ETB',period,winners:[row],...extra});
test('twenty thousand public winner reads share one in-flight request; accounts and periods remain distinct',async()=>{
 const env={},other={},calls=[];const read=async(e,p)=>{calls.push([e,p]);await new Promise(r=>setImmediate(r));return feed(p);};
 const values=await Promise.all(Array.from({length:20000},()=>readCachedWinnerFeed(env,'day',{read})));
 assert.equal(calls.length,1);assert(values.every(v=>v===values[0]));
 await readCachedWinnerFeed(env,'month',{read});await readCachedWinnerFeed(other,'day',{read});assert.equal(calls.length,3);
 assert.deepEqual(Object.keys(values[0]).sort(),['currency','period','winners']);assert.deepEqual(values[0].winners,[row]);
});
test('public winner cache expires, rolls over at GMT+3 midnight, and never retains a failed request',async()=>{
 let clock=Date.parse('2026-12-09T20:59:59Z'),calls=0;const env={},now=()=>clock,read=async()=>{calls++;return feed();};
 await readCachedWinnerFeed(env,'day',{read,now});clock+=2000;await readCachedWinnerFeed(env,'day',{read,now});assert.equal(calls,2);
 clock+=15001;await readCachedWinnerFeed(env,'day',{read,now});assert.equal(calls,3);
 const failing={};let attempts=0;const recover=async()=>++attempts===1?new Response(null,{status:503}):feed();
 await assert.rejects(readCachedWinnerFeed(failing,'day',{read:recover}),/WINNERS_UNAVAILABLE/);
 assert.equal((await readCachedWinnerFeed(failing,'day',{read:recover})).winners.length,1);assert.equal(attempts,2);
});
test('only masked ETB payout fields enter the public cache; raw identities and malformed results are excluded',async()=>{
 const data=await readCachedWinnerFeed({},'day',{read:async()=>feed('day',{secret:'PRIVATE',winners:[{...row,phone:'PRIVATE',wallet_balance:999},{...row,player:'0911000000'}]})});
 assert.deepEqual(data.winners,[row]);assert.doesNotMatch(JSON.stringify(data),/PRIVATE|phone|wallet_balance|0911000000/);
 await assert.rejects(readCachedWinnerFeed({},'day',{read:async()=>Response.json({currency:'USD',period:'day',winners:[]})}),/WINNERS_INVALID/);
});
