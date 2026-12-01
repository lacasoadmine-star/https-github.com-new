import {randomUUID} from 'node:crypto';
import {createM40Binding,SQL} from '../binding.mjs';
import {MODEL,IDENTITY,GAME_ID,cash,sha,fail,roundFromStops} from '../model.mjs';

export const USER='isolated-m40-player',HOUSE='house',COOKIE='a'.repeat(64);
export const request=(options={})=>new Request('https://fixture.invalid/api/slots/spin',{
  method:options.method??'POST',headers:{cookie:'sw_session='+COOKIE,origin:'https://fixture.invalid','content-type':'application/json',...options.headers}});
export const spinBody=(changes={})=>({gameId:GAME_ID,bet:'0.40',roundToken:randomUUID(),
  sessionGuard:sha('fresh-account-session-v1\0'+USER+'\0'+COOKIE),...IDENTITY,...changes});
export const gambleBody=(parent,changes={})=>({...spinBody(),bet:undefined,roundId:parent.roundId,choice:'RED',expectedAttempt:1,expectedStake:parent.finalWin,...changes});
// No bet field is permitted on GAMBLE requests.
export function x2Body(parent,changes={}){const body=gambleBody(parent,changes);delete body.bet;return body;}
export const winningStops=MODEL.strips.map(strip=>(strip.indexOf('seven')+2)%24);

export function fixture(options={}){
  let state={wallets:{[USER]:options.player??10000000n,[HOUSE]:options.house??100000000000n},
    rounds:[],actions:[],shared:[],moves:[],claims:{},active:null,capacity:null},queue=Promise.resolve();
  let enabled=true,gambleEnabled=true,authenticated=USER,clock=Date.parse('2026-12-01T05:00:00Z'),sampleCalls=0,guardCalls=0;
  const result=rows=>({rowCount:rows.length,rows});
  const client={async query(sql,p){
    if(sql===SQL.oldSpin)return result(state.rounds.filter(r=>r.user_id===p[0]&&r.request_key===p[1]));
    if(sql===SQL.oldAction)return result(state.actions.filter(r=>r.user_id===p[0]&&r.request_key===p[1]));
    if(sql===SQL.spinCollision)return result(state.rounds.filter(r=>r.user_id===p[0]&&r.request_key===p[1]));
    if(sql===SQL.actionCollision)return result(state.actions.filter(r=>r.user_id===p[0]&&r.request_key===p[1]));
    if(sql===SQL.parent)return result(state.rounds.filter(r=>r.round_id===p[0]&&r.user_id===p[1]));
    if(sql===SQL.latest)return result(state.rounds.filter(r=>r.user_id===p[0]&&r.game_id===p[1]).slice(-1));
    if(sql===SQL.lastGamble)return result(state.actions.filter(r=>r.parent_id===p[0]&&r.kind==='GAMBLE').sort((a,b)=>b.attempt-a.attempt).slice(0,1));
    if(sql===SQL.order)return result(state.shared.filter(r=>r.id===p[0]&&r.user_id===p[1]));
    if(sql===SQL.newer)return result(state.shared.filter(r=>r.user_id===p[0]&&r.settled_order>BigInt(p[1])).slice(0,1));
    if(sql===SQL.recordSpin){state.rounds.push({round_id:p[0],user_id:p[1],game_id:p[2],bet:p[3],base_bet:p[4],total_win:p[5],wheel_multiplier:p[6],request_key:p[7],request_hash:p[8],result_json:JSON.parse(p[9]),math_sha256:p[10],is_free:p[11],created_at:new Date(clock).toISOString()});return result([]);}
    if(sql===SQL.recordShared){state.shared.push({id:p[0],user_id:p[1],game:p[2],bet:p[3],payout:p[4],outcome:JSON.parse(p[5]),settled_order:BigInt(state.shared.length+1)});return result([]);}
    if(sql===SQL.recordAction){state.actions.push({id:p[0],parent_id:p[1],user_id:p[2],kind:p[3],request_key:p[4],request_hash:p[5],attempt:p[6],result_json:JSON.parse(p[7])});return result([]);}
    throw Error('Unexpected fixture query');
  }};
  const dependencies={authenticate:async()=>authenticated,hash:sha,cash,accepting:()=>enabled,
    async transaction(operation){let release;const previous=queue;queue=new Promise(resolve=>release=resolve);await previous;const before=structuredClone(state);try{return await operation(client);}catch(error){state=before;throw error;}finally{release();}},
    lockWallets:async()=>Object.entries(state.wallets).map(([id,balance])=>({id,balance:String(balance)})),
    houseFor:()=>HOUSE,balance:async(_client,user)=>state.wallets[user],
    async move(_client,user,round,game,kind,amount,from,to){
      if(state.wallets[from]<amount)fail('INSUFFICIENT_FUNDS',402);
      state.wallets[from]-=amount;state.wallets[to]+=amount;state.moves.push({user,round,game,kind,amount,from,to});
    },
    assertNoActive:async()=>{if(state.active)fail('FINISH_ACTIVE_ROUND:'+state.active.gameId,409);},
    activeRound:async()=>state.active,
    assertPlayerCapacity:async(_client,_user,before,stake,maximum)=>{if(state.capacity!==null&&before-stake+maximum>state.capacity)fail('ACCOUNT_BALANCE_LIMIT',409);},
  };
  async function guardLegacy(_client,identity,operation){
    guardCalls++;
    const key=identity.userId+'\0'+identity.requestKey.toLowerCase(),prior=state.claims[key];
    if(prior&&prior.gameId!==identity.gameId)fail('SHARED_REQUEST_OWNER_CONFLICT',409);
    const replay=state.rounds.some(r=>r.user_id===identity.userId&&r.request_key===identity.requestKey)||state.actions.some(r=>r.user_id===identity.userId&&r.request_key===identity.requestKey);
    if(!replay&&state.active)fail('FINISH_ACTIVE_ROUND:'+state.active.gameId,409);
    state.claims[key]??={gameId:identity.gameId};
    return operation();
  }
  async function guardLegacyAction(c,identity,operation){
    const parent=state.rounds.find(r=>r.round_id===identity.roundId&&r.user_id===identity.userId);
    return parent?guardLegacy(c,{...identity,gameId:parent.game_id},operation):operation();
  }
  const binding=createM40Binding({dependencies,guardLegacy,guardLegacyAction,releaseEnabled:()=>enabled,gambleEnabled:()=>gambleEnabled,
    origin:'https://fixture.invalid',fixture:{isolated:true,now:()=>clock,
      colorIndex:()=>options.color??0,
      sample:({bet,roundId})=>{sampleCalls++;return roundFromStops({bet,roundId,stops:options.stops??winningStops,wheel:options.wheel??1});},
      fault:point=>{if(options.fault===point)throw Error('INJECTED_FAULT');}}});
  return {binding,dependencies,guardLegacy,guardLegacyAction,client,get state(){return state;},get sampleCalls(){return sampleCalls;},get guardCalls(){return guardCalls;},
    disable(){enabled=false;gambleEnabled=false;},disableGamble(){gambleEnabled=false;},signOut(){authenticated=null;},advance(ms){clock+=ms;},
    newer(game='unrelated-protected-game'){state.shared.push({id:randomUUID(),user_id:USER,game,settled_order:BigInt(state.shared.length+1)});},
  };
}
