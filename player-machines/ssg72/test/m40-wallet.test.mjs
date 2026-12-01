import test from 'node:test';
import assert from 'node:assert/strict';
import {M40WalletAdapter} from '../multi-hot-40/wallet.mjs';
const gameId='ssg72_multi_hot_40_v1',session='a'.repeat(64),guard='d'.repeat(64),model={mathVersion:'law1',engineVersion:'engine1',mathSha256:'b'.repeat(64)};
function fixture(){const data=new Map(),sent=[];let fail=false;const api=new M40WalletAdapter({storage:{getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)},fetcher:async(path,init)=>{sent.push({path,body:init.body&&JSON.parse(init.body)});if(fail)throw Error('response interrupted');const body=init.body&&JSON.parse(init.body);const response=path.includes('/state/')?{sessionGuard:guard}:path.endsWith('/gamble')?{gameId,currency:'ETB',roundId:body.roundId,roundToken:body.roundToken,choice:body.choice,attempt:body.expectedAttempt,stake:body.expectedStake,...Object.fromEntries(Object.keys(model).map(key=>[key,body[key]]))}:{gameId,bet:body?.bet,requestKey:body?.roundToken,...Object.fromEntries(Object.keys(model).map(key=>[key,body?.[key]]))};return new Response(JSON.stringify(response));}});api.bind(session,gameId);return{api,data,sent,setFail:v=>fail=v};}
test('M40 spin persists all pins and reuses the same financial token after interruption',async()=>{
 const f=fixture();await f.api.state(gameId);f.sent.length=0;f.setFail(true);await assert.rejects(f.api.spin('0.40',model),/interrupted/);const first=f.sent[0].body;
 assert.equal(first.sessionGuard,guard);for(const key of Object.keys(model))assert.equal(first[key],model[key]);
 f.setFail(false);await f.api.spin('0.40',{...model,mathVersion:'new-law'});assert.deepEqual(f.sent[1].body,first);
 await assert.rejects(f.api.spin('0.80',model),/BET_CONFLICT/);assert.equal(f.sent.length,2);f.api.close();
});
test('M40 gamble retains parent identity, expected stake/attempt and recovery token',async()=>{
 const f=fixture();await f.api.state(gameId);f.sent.length=0;const round={...model,gameId,bet:'0.40',roundId:crypto.randomUUID()};f.setFail(true);
 await assert.rejects(f.api.gamble(round,'RED',{expectedAttempt:1,expectedStake:'2.00'}),/interrupted/);f.setFail(false);
 await f.api.gamble(round,'RED',{expectedAttempt:2,expectedStake:'4.00'});assert.deepEqual(f.sent[0].body,f.sent[1].body);
 assert.equal(f.sent[1].body.expectedAttempt,1);assert.equal(f.sent[1].body.sessionGuard,guard);
 await assert.rejects(f.api.gamble(round,'BLACK'),/CONFLICT/);f.api.close();
});
test('M40 state requires the canonical guard separately from the machine journal identity',async()=>{
 const f=fixture();await f.api.state(gameId);f.api.fetcher=async()=>new Response(JSON.stringify({sessionGuard:'invalid'}));
 await assert.rejects(f.api.state(gameId),/ACCOUNT_GUARD_REQUIRED/);assert.throws(()=>f.api.bind(session,'multi_hot_5_video'),/IDENTITY/);f.api.close();
});
test('M40 rejects an unrelated SPIN acknowledgement without discarding the uncertain journal',async()=>{
 const f=fixture();await f.api.state(gameId);f.api.fetcher=async(_path,init)=>{const body=JSON.parse(init.body);return new Response(JSON.stringify({...model,gameId,bet:body.bet,requestKey:crypto.randomUUID()}));};
 await assert.rejects(f.api.spin('0.40',model),/SPIN_RESPONSE_IDENTITY/);assert.ok(f.api.pending());f.api.close();
});
test('M40 rejects wrong-token or wrong-model GAMBLE acknowledgement while retaining recovery',async()=>{
 for(const changed of [{roundToken:crypto.randomUUID()},{mathSha256:'f'.repeat(64)}]){
  const f=fixture();await f.api.state(gameId);const round={...model,gameId,bet:'0.40',roundId:crypto.randomUUID()};
  f.api.fetcher=async(_path,init)=>{const body=JSON.parse(init.body);return new Response(JSON.stringify({...model,gameId,currency:'ETB',roundId:body.roundId,roundToken:body.roundToken,choice:body.choice,attempt:body.expectedAttempt,stake:body.expectedStake,...changed}));};
  await assert.rejects(f.api.gamble(round,'RED',{expectedAttempt:1,expectedStake:'2.00'}),/GAMBLE_RESPONSE_IDENTITY/);assert.ok(f.api.pending(f.api.actionKey));f.api.close();
 }
});
test('M40 permits explicit history/recovery reads during another active game but blocks ordinary new-round preflight',async()=>{
 const f=fixture();f.api.fetcher=async()=>new Response(JSON.stringify({sessionGuard:guard,blockedByActiveGame:'protected_habesha'}));
 await assert.rejects(f.api.state(gameId),/OTHER_GAME_ACTIVE/);
 assert.equal((await f.api.state(gameId,{allowBlocked:true})).blockedByActiveGame,'protected_habesha');
 f.data.set(f.api.actionKey,JSON.stringify({gameId,bet:'0.40',roundToken:crypto.randomUUID(),sessionId:session}));
 assert.equal((await f.api.state(gameId)).blockedByActiveGame,'protected_habesha');f.api.close();
});
