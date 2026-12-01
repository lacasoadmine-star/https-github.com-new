import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createM40Binding} from '../binding.mjs';
import {MODEL,IDENTITY,GAME_ID,cash} from '../model.mjs';
import {verifyM40Receipt} from '../../../player-machines/ssg72/multi-hot-40/receipt.mjs';
import {validateGamble} from '../../../player-machines/public/contract.mjs';
import {fixture,request,spinBody,x2Body,USER,HOUSE} from './fixture.mjs';
const rejects=code=>error=>error.code===code||error.message===code;
const clone=h=>structuredClone(h.state);

test('candidate remains closed without explicit per-title release and exact final ownership guards',async()=>{
  const h=fixture();
  const closed=createM40Binding({dependencies:h.dependencies,guardLegacy:h.guardLegacy,guardLegacyAction:h.guardLegacyAction,origin:'https://fixture.invalid'});
  assert.equal(closed.publicModel().enabled,false);
  const before=clone(h);await assert.rejects(closed.spin(request(),spinBody()),rejects('SLOT_RELEASE_NOT_ENABLED'));assert.deepEqual(h.state,before);
  assert.throws(()=>createM40Binding({dependencies:h.dependencies,origin:'https://fixture.invalid'}),/M40_EXISTING_HOST_GUARD_REQUIRED/);
});
test('one new M40 spin settles in existing canonical tables with a fully compatible receipt',async()=>{
  const h=fixture(),body=spinBody(),before=clone(h),result=await h.binding.spin(request(),body);
  assert.equal(verifyM40Receipt(result,MODEL,body.bet),result);
  assert.equal(result.walletSettled,true);assert.equal(result.gameId,GAME_ID);assert.equal(result.requestKey,body.roundToken);
  assert.equal(h.state.rounds.length,1);assert.equal(h.state.shared.length,1);assert.equal(h.state.shared[0].id,'nine:'+result.roundId);
  assert.equal(h.state.wallets[USER]+h.state.wallets[HOUSE],before.wallets[USER]+before.wallets[HOUSE]);
  assert.deepEqual(h.state.moves.map(x=>x.kind),['BET','WIN']);assert.equal(h.guardCalls,1);
  assert.equal(result.walletReceipt.chargedStake,'0.40');assert.equal(result.finalWin,'7.20');
});
test('concurrent duplicate token produces one draw and one wallet debit',async()=>{
  const h=fixture(),body=spinBody();const results=await Promise.all(Array.from({length:5},()=>h.binding.spin(request(),body)));
  for(const result of results)assert.deepEqual(result,results[0]);
  assert.equal(h.sampleCalls,1);assert.equal(h.state.rounds.length,1);assert.equal(h.state.moves.filter(m=>m.kind==='BET').length,1);
});
test('accepted spin replays after emergency stop and another active game without mutation',async()=>{
  const h=fixture(),body=spinBody(),accepted=await h.binding.spin(request(),body);
  h.disable();h.state.active={gameId:'protected_habesha',roundId:'retained'};
  const before=clone(h);assert.deepEqual(await h.binding.spin(request(),{...body,replayOnly:true}),accepted);assert.deepEqual(h.state,before);
  assert.equal(h.sampleCalls,1);
});
test('request fingerprint prevents stake changes and token collisions with another financial family',async()=>{
  const h=fixture(),body=spinBody();await h.binding.spin(request(),body);let before=clone(h);
  await assert.rejects(h.binding.spin(request(),{...body,bet:'0.80'}),rejects('IDEMPOTENCY_PARAMETER_CONFLICT'));assert.deepEqual(h.state,before);
  const next=spinBody();h.state.claims[USER+'\0'+next.roundToken]={gameId:'protected_foxy_hot_20_native'};before=clone(h);
  await assert.rejects(h.binding.spin(request(),next),rejects('SHARED_REQUEST_OWNER_CONFLICT'));assert.deepEqual(h.state,before);
});
test('all three pins, cookie guard and request allowlist are mandatory before a new debit',async()=>{
  for(const key of Object.keys(IDENTITY)){
    const h=fixture(),before=clone(h);await assert.rejects(h.binding.spin(request(),spinBody({[key]:'stale'})),rejects('GAME_RULES_UPDATED_RELOAD'));assert.deepEqual(h.state,before);assert.equal(h.sampleCalls,0);
  }
  for(const changes of [{sessionGuard:'b'.repeat(64)},{identity:'another-player'},{paytable:{}},{outcome:{finalWin:'9999.00'}}]){
    const h=fixture(),before=clone(h);await assert.rejects(h.binding.spin(request(),spinBody(changes)));assert.deepEqual(h.state,before);assert.equal(h.sampleCalls,0);
  }
  const h=fixture();h.signOut();await assert.rejects(h.binding.spin(request(),spinBody()),rejects('PLAYER_LOGIN_REQUIRED'));assert.equal(h.state.moves.length,0);
});
test('replay-only unknown key never samples or creates credit',async()=>{
  const h=fixture(),before=clone(h);await assert.rejects(h.binding.spin(request(),spinBody({replayOnly:true})),rejects('ROUND_NOT_FOUND'));
  assert.deepEqual(h.state,before);assert.equal(h.sampleCalls,0);
});
test('balance, complete maximum house liability, account cap and merged active owner gate new spins',async()=>{
  for(const [options,configure,code] of [
    [{player:39n},()=>{},'INSUFFICIENT_FUNDS'],
    [{house:99999n},()=>{},'HOUSE_RESERVE_INSUFFICIENT'],
    [{},h=>{h.state.capacity=h.state.wallets[USER];},'ACCOUNT_BALANCE_LIMIT'],
    [{},h=>{h.state.active={gameId:'protected_habesha',roundId:'retained'};},'FINISH_ACTIVE_ROUND:protected_habesha'],
  ]){
    const h=fixture(options);configure(h);const before=clone(h);await assert.rejects(h.binding.spin(request(),spinBody()),rejects(code));assert.deepEqual(h.state,before);assert.equal(h.sampleCalls,0);
  }
});
test('house reserve checks use the final reservations-aware balance facade',async()=>{
  const h=fixture({house:100010n}),read=h.dependencies.balance;
  h.dependencies.balance=async(c,uid)=>(await read(c,uid))-(uid===HOUSE?20n:0n);
  const before=clone(h);await assert.rejects(h.binding.spin(request(),spinBody()),rejects('HOUSE_RESERVE_INSUFFICIENT'));assert.deepEqual(h.state,before);
});
test('financial failures roll back debits, credits, shared order and owner claims atomically',async()=>{
  for(const fault of ['after_debit','after_credit','before_commit']){
    const h=fixture({fault}),before=clone(h);await assert.rejects(h.binding.spin(request(),spinBody()),/INJECTED_FAULT/);assert.deepEqual(h.state,before);
  }
});
test('state exposes the exact model and independent server-session guard without changing the ledger',async()=>{
  const h=fixture(),result=await h.binding.spin(request(),spinBody()),before=clone(h),state=await h.binding.state(request({method:'GET'}));
  assert.equal(state.gameId,GAME_ID);assert.equal(state.sessionGuard,spinBody().sessionGuard);assert.equal(state.game.enabled,true);
  assert.equal(state.game.operatorLaw.providerPrivateRngVerified,false);assert.equal(state.freeSpinsRemaining,0);
  assert.equal(state.round.result.roundId,result.roundId);assert.equal(state.round.gamble.available,true);assert.equal(state.round.gamble.expectedAttempt,1);assert.equal(state.round.gamble.expectedStake,'7.20');assert.deepEqual(h.state,before);
});
test('five scoped gambles retain PR25 settled-credit semantics and complete client aliases',async()=>{
  const h=fixture(),parent=await h.binding.spin(request(),spinBody());let stake=parent.finalWin;
  for(let attempt=1;attempt<=5;attempt++){
    const body=x2Body(parent,{expectedAttempt:attempt,expectedStake:stake}),result=await h.binding.gamble(request(),body);
    assert.equal(validateGamble(result,MODEL,{roundId:parent.roundId,choice:'RED',expectedAttempt:attempt,expectedStake:stake}),result);
    assert.equal(result.won,true);assert.equal(result.cardColor,'RED');assert.equal(result.maxAttempts,5);stake=result.payout;
  }
  const before=clone(h);await assert.rejects(h.binding.gamble(request(),x2Body(parent,{expectedAttempt:6,expectedStake:stake})),rejects('GAMBLE_LIMIT'));assert.deepEqual(h.state,before);assert.equal(h.state.actions.length,5);
});
test('gamble duplicate recovery survives release closure and makes no second transfer',async()=>{
  const h=fixture(),parent=await h.binding.spin(request(),spinBody()),body=x2Body(parent),result=await h.binding.gamble(request(),body);
  h.disable();const before=clone(h);assert.deepEqual(await h.binding.gamble(request(),{...body,replayOnly:true}),result);assert.deepEqual(h.state,before);
});
test('reload state restores the last accepted gamble receipt independently of current stake or release eligibility',async()=>{
  const h=fixture(),parent=await h.binding.spin(request(),spinBody());
  assert.equal((await h.binding.state(request())).round.lastGamble,null);
  const first=await h.binding.gamble(request(),x2Body(parent));
  assert.deepEqual((await h.binding.state(request())).round.lastGamble,first);
  const lost=await h.binding.gamble(request(),x2Body(parent,{choice:'BLACK',expectedAttempt:2,expectedStake:first.payout}));
  assert.equal(lost.won,false);assert.equal(lost.payout,'0.00');h.disableGamble();
  const before=clone(h),reloaded=await h.binding.state(request());
  assert.deepEqual(reloaded.round.lastGamble,lost);assert.deepEqual(reloaded.round.result,parent);
  assert.equal(reloaded.round.lastGamble.cardColor,'RED');assert.equal(reloaded.round.lastGamble.choice,'BLACK');
  assert.equal(reloaded.round.lastGamble.attempt,2);assert.equal(reloaded.round.gamble.expectedAttempt,3);
  assert.equal(reloaded.round.gamble.expectedStake,'0.00');assert.equal(reloaded.round.gamble.available,false);
  assert.deepEqual(h.state,before);
});
test('concurrent gamble tabs cannot debit the same expected attempt twice',async()=>{
  const h=fixture(),parent=await h.binding.spin(request(),spinBody());
  const settled=await Promise.allSettled([h.binding.gamble(request(),x2Body(parent)),h.binding.gamble(request(),x2Body(parent))]);
  assert.equal(settled.filter(x=>x.status==='fulfilled').length,1);assert.equal(settled.find(x=>x.status==='rejected').reason.code,'GAMBLE_STATE_CHANGED');assert.equal(h.state.actions.length,1);
});
test('a losing gamble cannot be gambled again or paid twice',async()=>{
  const h=fixture({color:1}),parent=await h.binding.spin(request(),spinBody()),result=await h.binding.gamble(request(),x2Body(parent));
  assert.equal(result.payout,'0.00');assert.equal(result.won,false);const before=clone(h);
  await assert.rejects(h.binding.gamble(request(),x2Body(parent,{expectedAttempt:2,expectedStake:'0.00'})),rejects('NO_GAMBLE_WINNINGS'));assert.deepEqual(h.state,before);
});
test('gamble expiry follows canonical shared order across all games and the ten-minute window',async()=>{
  for(const expire of [h=>h.newer(),h=>h.advance(600001)]){
    const h=fixture(),parent=await h.binding.spin(request(),spinBody());expire(h);const before=clone(h);
    await assert.rejects(h.binding.gamble(request(),x2Body(parent)),rejects('GAMBLE_EXPIRED'));assert.deepEqual(h.state,before);
  }
});
test('M40 gamble refuses protected foreign parents and wins above the explicit500ETB ceiling',async()=>{
  const foreign=fixture(),parent=await foreign.binding.spin(request(),spinBody());foreign.state.rounds[0].game_id='foxy_hot_20_native';const before=clone(foreign);
  await assert.rejects(foreign.binding.gamble(request(),x2Body(parent)),rejects('STORED_ROUND_INTEGRITY_MISMATCH'));assert.deepEqual(foreign.state,before);
  const large=fixture(),win=await large.binding.spin(request(),spinBody({bet:'100.00'}));assert.ok(Number(win.finalWin)>500);const saved=clone(large);
  await assert.rejects(large.binding.gamble(request(),x2Body(win)),rejects('GAMBLE_STAKE_LIMIT'));assert.deepEqual(large.state,saved);
});
test('gamble rollback restores wallet, action journal and exact owner claim',async()=>{
  for(const fault of ['after_gamble_debit','before_gamble_commit']){
    const h=fixture({fault}),parent=await h.binding.spin(request(),spinBody()),before=clone(h);
    await assert.rejects(h.binding.gamble(request(),x2Body(parent)),/INJECTED_FAULT/);assert.deepEqual(h.state,before);
  }
});
test('corrupted saved outcomes and actions fail closed instead of replaying fabricated receipts',async()=>{
  const h=fixture(),body=spinBody(),parent=await h.binding.spin(request(),body);
  h.state.rounds[0].result_json.grid[0][0]='lemon';const before=clone(h);
  await assert.rejects(h.binding.spin(request(),body),rejects('STORED_ROUND_INTEGRITY_MISMATCH'));assert.deepEqual(h.state,before);
  const g=fixture(),p=await g.binding.spin(request(),spinBody()),action=x2Body(p);await g.binding.gamble(request(),action);
  g.state.actions[0].result_json.payout='9999.00';const saved=clone(g);
  await assert.rejects(g.binding.gamble(request(),action),rejects('STORED_ACTION_INTEGRITY_MISMATCH'));assert.deepEqual(g.state,saved);
});
test('the binding delegates every other game and enforces origin for its own HTTP actions',async()=>{
  const h=fixture(),req=request();
  for(const id of ['habeshafortune5_native','hot_foxy_20','foxy_hot_20_native','multi_hot_5_native','fresh_multihot40']){
    assert.equal(h.binding.handles(id),false);assert.equal(await h.binding.handle(req,{path:'/api/spin',body:{gameId:id}}),null);
  }
  const old=[{id:'protected',features:{freeSpins:{spins:0}}}],catalogue=h.binding.publicGames(old);assert.equal(catalogue[0],old[0]);assert.equal(catalogue.length,2);assert.equal(old.length,1);
  const modelResponse=await h.binding.handle(new Request('https://fixture.invalid/api/slots/games/'+GAME_ID));assert.equal((await modelResponse.json()).id,GAME_ID);
  await assert.rejects(h.binding.handle(request({headers:{origin:'https://wrong.invalid'}}),{path:'/api/spin',body:spinBody()}),rejects('INVALID_ORIGIN'));assert.equal(h.state.moves.length,0);
});
