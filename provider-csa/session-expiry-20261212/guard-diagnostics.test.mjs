import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {patchPrivateWallet,playSessionDiagnosticsRuntimeSource} from '../server/wallet-stable-player.mjs';

function observerFixture({logger}={}){
 let at=1000000;const events=[];
 const sandbox={Date:{now:()=>at},console:{warn:logger||((line)=>events.push(JSON.parse(line)))}};
 const observe=vm.runInNewContext(playSessionDiagnosticsRuntimeSource()+'swObservePlayGuard',sandbox);
 return{observe,events,advance(ms){at+=ms;}};
}

test('guard observations contain fixed categories only and are bounded per action/reason',()=>{
 const {observe,events,advance}=observerFixture();
 observe('heartbeat','STATE_ENDED');observe('heartbeat','STATE_ENDED');
 assert.equal(events.length,1);
 advance(59999);observe('heartbeat','STATE_ENDED');assert.equal(events.length,1);
 observe('open','STATE_ENDED');observe('heartbeat','LEASE_EXPIRED');assert.equal(events.length,3);
 advance(1);observe('heartbeat','STATE_ENDED');assert.equal(events.length,4);
 assert.deepEqual(events[0],{event:'csa_play_guard_refused',action:'heartbeat',reason:'STATE_ENDED',financialWrites:0});
 for(const event of events)assert.deepEqual(Object.keys(event).sort(),['action','event','financialWrites','reason']);
 for(const [action,reason]of[['arbitrary-request','STATE_ENDED'],['heartbeat','secret-user-input'],['create','SCOPED_MISSING'],['end-current','SCOPED_MISSING']])observe(action,reason);
 assert.equal(events.length,4);
});

test('logger failure cannot replace the existing private guard error',()=>{
 const {observe}=observerFixture({logger(){throw Error('logger unavailable');}});
 const original=(code,status)=>{throw Object.assign(Error(code),{code,status});};
 for(const action of ['open','heartbeat','end'])assert.throws(()=>{
  observe(action,'SCOPED_MISSING');original('PLAY_SESSION_EXPIRED',410);
 },error=>error.code==='PLAY_SESSION_EXPIRED'&&error.status===410);
});

test('the private source changes only its two original browser guard observations',()=>{
 assert.throws(()=>patchPrivateWallet('unverified private runtime'),/UNVERIFIED_RUNTIME/);
 if(!process.env.SUPERWIN_PRIVATE_WALLET_SOURCE)return;
 const source=readFileSync(process.env.SUPERWIN_PRIVATE_WALLET_SOURCE,'utf8'),patched=patchPrivateWallet(source);
 const missing='g.rowCount!==1&&(swObservePlayGuard(o,"SCOPED_MISSING"),m("PLAY_SESSION_EXPIRED",410));';
 const state='(Number(I.expires)<=l||I.state!==(o==="open"?"pending":"active"))&&(swObservePlayGuard(o,Number(I.expires)<=l?"LEASE_EXPIRED":I.state==="ended"?"STATE_ENDED":I.state==="pending"?"STATE_PENDING":I.state==="active"?"STATE_ACTIVE":"STATE_OTHER"),m("PLAY_SESSION_EXPIRED",410))';
 assert.equal(patched.split(missing).length,2);assert.equal(patched.split(state).length,2);
 // Source loaded by the handler remains hash-pinned, and the callback's
 // separate403 guard plus its original native-session check are unchanged.
 for(const exact of ['(T.state!=="active"||Number(T.expires)<=d()||E.game_id&&E.game_id!==T.game_id)&&m("PLAY_SESSION_EXPIRED",403)',
 '(await f.query(St,[L,T.auth_hash,d()])).rowCount!==1&&m("PLAY_SESSION_EXPIRED",403)',
 'SELECT * FROM sw_csa.play_sessions WHERE id=$1 AND account_id=$2 AND user_id=$3 AND auth_hash=$4 FOR UPDATE',
 'UPDATE sw_csa.play_sessions SET state=\'ended\' WHERE account_id=$1 AND user_id=$2 AND auth_hash=$3 AND state IN(\'pending\',\'active\')'])assert(source.includes(exact)&&patched.includes(exact));
 const money=source.match(/transfer:`([\s\S]*?)`,journal:/)?.[1];assert(money&&patched.includes(money));
 assert(!playSessionDiagnosticsRuntimeSource().includes('.query('));
});
