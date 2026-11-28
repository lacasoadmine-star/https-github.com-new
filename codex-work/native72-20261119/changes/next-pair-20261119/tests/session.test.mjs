import test from 'node:test';
import assert from 'node:assert/strict';
import * as mh10 from '../mh10/session.mjs';
import * as safari from '../safari/session.mjs';
const identity={mathVersion:'existing-fixture-v1',engineVersion:'existing-engine-v1',mathSha256:'b'.repeat(64)};
const guardA='a'.repeat(64),guardB='c'.repeat(64);
const token=index=>'00000000-0000-4000-8000-'+String(index).padStart(12,'0');
const decimal=value=>`${value/100n}.${String(value%100n).padStart(2,'0')}`;
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};};
const memory=()=>{const data=new Map();return {data,getItem:key=>data.get(key)??null,setItem:(key,value)=>data.set(key,value),removeItem:key=>data.delete(key)};};
const nextTurn=()=>new Promise(resolve=>setImmediate(resolve));
test('Safari keeps its existing read-only history transport available to the menu',async()=>{
 const history={items:[]};let calls=0;
 const adapter={state:async()=>account(safari),history:async()=>{calls++;return history;}};
 const session=new safari.Session({transport:adapter,storage:memory()});
 await session.connect();assert.equal(session.transport,adapter);
 assert.equal(await session.transport.history(),history);assert.equal(calls,1);
});
function account(api,extra={}){
 const isMh10=api===mh10;
 return {authenticated:true,currency:'ETB',sessionGuard:guardA,balance:'100.00',game:{id:api.GAME_ID,reels:isMh10?5:3,rows:3,betLevels:['0.10','0.50','1.00','1.50','2.00'],...identity,symbols:isMh10?['seven','bell','grape','watermelon','lemon','plum','orange','cherry']:['j','q','k','a','zebra','elephant','tiger','lion','smartsoft'],wheel:{values:[1,2,3,4,5]},features:{gambleRounds:5,freeSpins:{spins:0}},enabled:true,freshReleaseReady:true},...extra};
}
function receipt(api,request,{win='0.00',before='100.00'}={}){
 const model=account(api).game,after=decimal(api.money(before)-api.money(request.bet)+api.money(win));
 return {gameId:api.GAME_ID,roundId:token(100),bet:request.bet,currency:'ETB',isFree:false,...identity,grid:Array.from({length:3},()=>Array(model.reels).fill(model.symbols[0])),wheelMultiplier:3,winLines:[],finalWin:win,balanceAfter:after,walletReceipt:{currency:'ETB',balanceBefore:before,chargedStake:request.bet,finalWin:win,balanceAfter:after}};
}
function fixture(api,{state=account(api),spin,storage=memory()}={}){
 const calls=[];let uuid=0,readState=async()=>structuredClone(state),sendSpin=spin??(async request=>receipt(api,request));
 const session=new api.Session({storage,uuid:()=>token(++uuid),request:async(path,body)=>{calls.push({path,body});return new URL(path,'https://isolated.invalid').pathname==='/api/slots/fresh-state'?readState():sendSpin(body,path);}});
 return {session,storage,calls,state,setState:fn=>{readState=fn;},setSpin:fn=>{sendSpin=fn;}};
}
for(const api of [mh10,safari]){
 const title=api===mh10?'MH10':'Safari',ready=api===mh10?'READY':'ready',waiting=api===mh10?'WAITING_FOR_RESULT':'uncertain',showing=api===mh10?'SHOWING_RESULT':'revealing';
 test(title+' scopes account refresh to its own exact existing game identity',async()=>{
  const f=fixture(api);await f.session.connect();
  assert.equal(f.calls[0].path,'/api/slots/fresh-state?gameId='+api.GAME_ID);
  assert.equal(f.calls[0].body,undefined);
 });
 test(title+' filters selector levels and refuses every new subminimum bet before writing or posting',async()=>{
  const f=fixture(api);await f.session.connect();
  assert.deepEqual(f.session.account.game.betLevels,['1.00','1.50','2.00']);assert.equal(f.session.account.game.minimumStake,'1.00');
  assert.deepEqual(f.state.game.betLevels,['0.10','0.50','1.00','1.50','2.00']);
  for(const bet of ['0.10','0.50','0.99'])await assert.rejects(f.session.spin(bet),/INVALID_BET/);
  assert.equal(f.calls.filter(c=>c.body).length,0);assert.equal(f.storage.data.size,0);
  for(const [key,value]of Object.entries(identity))assert.equal(f.session.account.game[key],value);
 });
 test(title+' offers only server-listed 1–40000 ETB bets and accepts the exact upper boundary',async()=>{
  const state=account(api,{balance:'100000.00'});state.game.betLevels=['0.50','1.00','40000.00','40000.01','50000.00'];
  const f=fixture(api,{state,spin:async request=>receipt(api,request,{before:'100000.00'})});await f.session.connect();
  assert.deepEqual(f.session.account.game.betLevels,['1.00','40000.00']);
  assert.equal(f.session.account.game.maximumStake,'40000.00');
  assert.deepEqual(state.game.betLevels,['0.50','1.00','40000.00','40000.01','50000.00'],'do not rewrite the server snapshot');
  for(const bet of ['40000.01','50000.00'])await assert.rejects(f.session.spin(bet),/INVALID_BET/);
  assert.equal(f.calls.filter(call=>call.body).length,0,'invalid new bets must never post');
  assert.equal(f.storage.data.size,0,'invalid new bets must not create a pending token');
  await f.session.spin('40000.00');
  assert.equal(f.calls.filter(call=>call.body).length,1);
  assert.equal(f.session.account.balance,'60000.00');
 });
 test(title+' refuses an advertised above-maximum-only list without inventing an allowed stake',async()=>{
  const state=account(api);state.game.betLevels=['40000.01','50000.00'];
  const f=fixture(api,{state});await assert.rejects(f.session.connect(),/NO_AVAILABLE_BETS/);
  assert.notEqual(f.session.phase,ready);assert.equal(f.storage.data.size,0);assert.equal(f.calls.filter(call=>call.body).length,0);
 });
 test(title+' preserves the exact identity of historical above-maximum recovery without exposing it as a new bet',async()=>{
  const state=account(api,{balance:'50000.00'}),f=fixture(api,{state,spin:async request=>receipt(api,request,{before:'100000.00'})});
  const saved={gameId:api.GAME_ID,bet:'50000.00',roundToken:token(79),sessionGuard:guardA,...identity};
  f.storage.setItem(f.session.key,JSON.stringify(saved));await f.session.connect();
  assert.equal(f.session.phase,waiting);assert.equal(f.session.account.game.betLevels.includes('50000.00'),false);
  await f.session.recover();const post=f.calls.find(call=>call.body).body;
  assert.equal(post.bet,'50000.00');assert.equal(post.roundToken,saved.roundToken);assert.equal(post.replayOnly,true);
  assert.equal(f.session.pending,null);assert.equal(f.session.account.balance,'50000.00');
 });
 test(title+' fails closed on an empty permitted list or malformed money',async()=>{
  for(const values of [['0.10'],[],['1'],['1.00','1.00'],['0.00','1.00']]){
   const state=account(api);state.game.betLevels=values;const f=fixture(api,{state});
   await assert.rejects(f.session.connect());assert.notEqual(f.session.phase,ready);assert.equal(f.storage.data.size,0);
  }
 });
 test(title+' applies a valid receipt once and blocks a second action while awaiting it',async()=>{
  const response=deferred(),f=fixture(api,{spin:()=>response.promise});await f.session.connect();
  const result=f.session.spin('1.00');await nextTurn();
  await assert.rejects(f.session.spin('1.00'),/NOT_READY/);
  const request=f.calls.find(c=>c.body).body;assert.equal(JSON.parse(f.storage.getItem(f.session.key)).roundToken,request.roundToken);
  response.resolve(receipt(api,request,{win:'5.00'}));const settled=await result;
  assert.equal(f.session.account.balance,'104.00');assert.equal(settled.walletReceipt.balanceAfter,'104.00');assert.equal(f.session.phase,showing);
  assert.equal(f.storage.getItem(f.session.key),null);assert.equal(f.calls.filter(c=>c.body).length,1);
 });
 test(title+' clears only a definite no-charge request and creates a new token for the next spin',async()=>{
  let rejected=true;const f=fixture(api,{spin:async request=>{if(rejected)throw new api.ApiError('HOUSE_RESERVE_INSUFFICIENT',503);return receipt(api,request);}});await f.session.connect();
  await assert.rejects(f.session.spin('1.00'),error=>error.definiteRejection===true);
  assert.equal(f.session.account.balance,'100.00');assert.equal(f.session.pending,null);assert.equal(f.storage.getItem(f.session.key),null);assert.equal(f.session.phase,ready);assert.equal(f.session.busy,false);
  rejected=false;await f.session.spin('1.00');const posts=f.calls.filter(c=>c.body);
  assert.notEqual(posts[0].body.roundToken,posts[1].body.roundToken);
 });
 test(title+' retains unknown 503 and recovers only the same token with the current server balance',async()=>{
  let attempts=0;const f=fixture(api,{spin:async request=>{if(!attempts++)throw new api.ApiError('UPSTREAM_UNAVAILABLE',503);return receipt(api,request);}});await f.session.connect();
  await assert.rejects(f.session.spin('1.00'));const saved=structuredClone(f.session.pending);
  assert.equal(f.session.phase,waiting);assert.equal(f.session.account.balance,'100.00');
  f.setState(async()=>account(api,{balance:'123.00'}));await f.session.recover();
  const posts=f.calls.filter(c=>c.body);assert.equal(posts[1].body.roundToken,saved.roundToken);assert.equal(posts[1].body.replayOnly,true);
  assert.equal(f.session.account.balance,'123.00');assert.equal(f.session.pending,null);
 });
 test(title+' keeps a malformed receipt pending without displaying its balance',async()=>{
  const f=fixture(api,{spin:async request=>{const result=receipt(api,request);result.walletReceipt.balanceAfter='9000.00';return result;}});await f.session.connect();
  await assert.rejects(f.session.spin('1.00'),/INVALID_RECEIPT/);
  assert.equal(f.session.phase,waiting);assert.equal(f.session.account.balance,'100.00');assert.ok(f.session.pending);assert.ok(f.storage.getItem(f.session.key));
 });
 for(const rejected of [false,true])test(title+' preserves a newer saved token when the old '+(rejected?'rejection':'receipt')+' arrives',async()=>{
  const response=deferred(),f=fixture(api,{spin:()=>response.promise});await f.session.connect();
  const result=f.session.spin('1.00');await nextTurn();const old=structuredClone(f.session.pending),newer={...old,roundToken:token(999)};
  const serialized=JSON.stringify(newer);f.storage.setItem(f.session.key,serialized);
  if(rejected)response.reject(new api.ApiError('HOUSE_RESERVE_INSUFFICIENT',503));else response.resolve(receipt(api,old));
  await assert.rejects(result);assert.equal(f.storage.getItem(f.session.key),serialized);assert.equal(f.session.account.balance,'100.00');assert.notEqual(f.session.phase,ready);
 });
 test(title+' rejects an old-session callback without unlocking or changing a newer in-flight session',async()=>{
  const oldResponse=deferred(),newResponse=deferred();let requests=0;const f=fixture(api,{spin:()=>++requests===1?oldResponse.promise:newResponse.promise});await f.session.connect();
  const oldResult=f.session.spin('1.00');await nextTurn();const old=structuredClone(f.session.pending);
  f.session.invalidate();const newer={...old,roundToken:token(900),sessionGuard:guardB};f.storage.setItem(f.session.key,JSON.stringify(newer));
  f.setState(async()=>account(api,{sessionGuard:guardB,balance:'777.00'}));await f.session.connect();const newResult=f.session.recover();await nextTurn();
  oldResponse.resolve(receipt(api,old));await assert.rejects(oldResult,/STALE_RESPONSE/);
  assert.equal(f.session.account.balance,'777.00');assert.equal(f.session.account.sessionGuard,guardB);assert.equal(f.session.busy,true);assert.equal(f.session.pending.roundToken,newer.roundToken);
  newResponse.resolve(receipt(api,newer));await newResult;
  assert.equal(f.session.account.balance,'777.00');assert.equal(f.session.busy,false);
 });
 test(title+' ignores a late older account snapshot after a newer connect',async()=>{
  const oldState=deferred(),f=fixture(api);f.setState(()=>oldState.promise);const first=f.session.connect();
  f.setState(async()=>account(api,{sessionGuard:guardB,balance:'777.00'}));await f.session.connect();
  oldState.resolve(account(api,{balance:'3.00'}));await assert.rejects(first,/STALE_RESPONSE/);
  assert.equal(f.session.account.balance,'777.00');assert.equal(f.session.account.sessionGuard,guardB);assert.equal(f.session.phase,ready);assert.equal(f.session.busy,false);
 });
 test(title+' replays an accepted historical subminimum stake without enabling it for a new spin',async()=>{
  const f=fixture(api);const saved={gameId:api.GAME_ID,bet:'0.10',roundToken:token(77),sessionGuard:guardA,...identity};f.storage.setItem(f.session.key,JSON.stringify(saved));await f.session.connect();
  assert.equal(f.session.phase,waiting);assert.equal(f.session.account.game.betLevels.includes('0.10'),false);
  await f.session.recover();const post=f.calls.find(c=>c.body).body;assert.equal(post.bet,'0.10');assert.equal(post.roundToken,saved.roundToken);assert.equal(post.replayOnly,true);
 });
 test(title+' does not erase an older unresolved token on a refusal of its replay',async()=>{
  let attempts=0;const f=fixture(api,{spin:async()=>{throw new api.ApiError(attempts++?'HOUSE_RESERVE_INSUFFICIENT':'UPSTREAM_UNAVAILABLE',503);}});await f.session.connect();
  await assert.rejects(f.session.spin('1.00'));const saved=f.storage.getItem(f.session.key);
  await assert.rejects(f.session.recover());assert.equal(f.storage.getItem(f.session.key),saved);assert.equal(f.session.phase,waiting);
 });
 test(title+' preserves current pending data if the account refresh after replay changes session',async()=>{
  const f=fixture(api);const saved={gameId:api.GAME_ID,bet:'1.00',roundToken:token(78),sessionGuard:guardA,...identity};f.storage.setItem(f.session.key,JSON.stringify(saved));await f.session.connect();
  f.setState(async()=>account(api,{sessionGuard:guardB,balance:'777.00'}));await assert.rejects(f.session.recover(),/ACCOUNT_CHANGED/);
  assert.equal(f.session.account.balance,'100.00');assert.equal(f.session.account.sessionGuard,guardA);assert.equal(f.storage.getItem(f.session.key),JSON.stringify(saved));
 });
 test(title+' transports named errors and credentials without a new settlement endpoint',async()=>{
  const calls=[];const request=api.transport(async(path,options)=>{calls.push({path,options});return Response.json({detail:'MINIMUM_BET_ONE_ETB'},{status:400});});
  await assert.rejects(request('/api/slots/spin',{gameId:api.GAME_ID,bet:'0.50'}),error=>error.status===400&&error.code==='MINIMUM_BET_ONE_ETB'&&error.definiteRejection===true);
  assert.equal(calls[0].options.credentials,'same-origin');assert.equal(calls[0].options.cache,'no-store');assert.equal(calls[0].options.redirect,'error');assert.equal(calls[0].path,'/api/slots/spin');
 });
 test(title+' binds a gamble to its existing stake and updates only its validated wallet receipt',async()=>{
  const state=account(api);state.round={result:{roundId:token(100)},gamble:{available:true,attempt:0,stake:'5.00'}};
  const f=fixture(api,{state,spin:async(request,path)=>{
   assert.equal(path,'/api/slots/gamble');assert.equal(request.gameId,undefined);assert.equal(request.kind,undefined);assert.equal(request.expectedStake,'5.00');assert.equal(request.expectedAttempt,1);
   return {roundId:request.roundId,choice:request.choice,attempt:1,maxAttempts:5,revealed:'RED',won:true,payout:'10.00',balanceAfter:'105.00',walletReceipt:{currency:'ETB',balanceBefore:'100.00',chargedStake:'5.00',finalWin:'10.00',balanceAfter:'105.00'}};
  }});await f.session.connect();await f.session.gamble('RED');
  assert.equal(f.session.account.balance,'105.00');assert.equal(f.session.pending,null);assert.equal(f.session.phase,showing);
 });
 test(title+' does not debit or retain a definitely rejected gamble attempt',async()=>{
  const state=account(api);state.round={result:{roundId:token(100)},gamble:{available:true,attempt:0,stake:'5.00'}};
  const f=fixture(api,{state,spin:async()=>{throw new api.ApiError('GAMBLE_STATE_CHANGED',409);}});await f.session.connect();
  await assert.rejects(f.session.gamble('BLACK'),error=>error.definiteRejection===true);
  assert.equal(f.session.account.balance,'100.00');assert.equal(f.session.pending,null);assert.equal(f.storage.getItem(f.session.key),null);
 });
}

test('Safari preserves and migrates the exact historical legacy action before replay',async()=>{
 const storage=memory(),legacy=memory(),pending={gameId:safari.GAME_ID,bet:'0.10',roundToken:token(77),sessionGuard:guardA,...identity};
 legacy.setItem('legacy',JSON.stringify({guard:guardA,kind:'spin',body:pending}));
 const calls=[],session=new safari.Session({storage,legacy:{storage:legacy,key:'legacy'},transport:{state:async()=>account(safari),spin:async body=>{calls.push(body);return receipt(safari,body);}}});
 await session.connect();assert.equal(legacy.getItem('legacy'),null);assert.deepEqual(session.pending,pending);
 await session.recover();assert.equal(calls[0].roundToken,pending.roundToken);assert.equal(calls[0].replayOnly,true);assert.equal(calls[0].bet,'0.10');
});

test('Safari does not merge two legacy/current requests that reuse a token with different stakes',async()=>{
 const storage=memory(),legacy=memory(),pending={gameId:safari.GAME_ID,bet:'1.00',roundToken:token(77),sessionGuard:guardA,...identity};
 const own=JSON.stringify(pending),old=JSON.stringify({guard:guardA,kind:'spin',body:{...pending,bet:'0.10'}});
 storage.setItem('zplay.fresh.20261114.'+safari.GAME_ID,own);legacy.setItem('legacy',old);
 const session=new safari.Session({storage,legacy:{storage:legacy,key:'legacy'},transport:{state:async()=>account(safari)}});
 await assert.rejects(session.connect(),/MULTIPLE_PENDING_ROUNDS/);assert.equal(storage.getItem(session.key),own);assert.equal(legacy.getItem('legacy'),old);
});
