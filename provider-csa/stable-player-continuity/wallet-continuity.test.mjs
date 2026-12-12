import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {isolatedDatabase,pg} from '../core-owner-spin-20261210/local-db.mjs';
import {STABLE_PLAYER_SCOPE_SQL,patchPrivateWallet,perGamePlayRuntimeSource} from '../server/wallet-stable-player.mjs';
import {repeatSafeWalletDdl} from '../server/wallet-repeat-schema.mjs';
import {LEGACY_PLAY_INDEX_SQL,CREATE_PER_GAME_INDEX_SQL,DROP_LEGACY_PLAY_INDEX_SQL,PER_GAME_INDEX_STATUS_SQL,PER_GAME_MODE_SQL,prepareMultiGameIndex} from '../server/per-game-play-index.mjs';

const createTables=`CREATE SCHEMA sw_csa;CREATE SCHEMA sw_rebuild;
 CREATE TABLE sw_rebuild.users(id text PRIMARY KEY,role text,status text);
 CREATE TABLE sw_csa.players(account_id text,user_id text,player_id text,currency text,enabled boolean);
 CREATE TABLE sw_csa.play_sessions(id text PRIMARY KEY,account_id text,user_id text,player_id text,currency text,
 auth_hash text,game_id text,state text,expires bigint,created_at timestamptz DEFAULT now());`;
const runtime=vm.runInNewContext(perGamePlayRuntimeSource()+'({endPending:swEndPendingGame,endActive:swEndActiveGame})',{
 m:(code,status)=>{throw Object.assign(Error(code),{code,status});}
});
const account='fixture-account',user='fixture-player',stable='zplay_'+'a'.repeat(48);
const activeFixtures=`INSERT INTO sw_rebuild.users VALUES('${user}','player','active');
 INSERT INTO sw_csa.players VALUES('${account}','${user}','${stable}','ETB',true);`;

test('per-game grants activate only after the validated online replacement and preserve callback identity',async t=>{
 const isolated=await isolatedDatabase('per_game_grants'),{pool}=isolated;
 const add=(id,game,state='pending')=>pool.query("INSERT INTO sw_csa.play_sessions(id,account_id,user_id,player_id,currency,auth_hash,game_id,state,expires)VALUES($1,$2,$3,$4,'ETB','fixture-auth',$5,$6,9999999999999)",[id,account,user,stable,game,state]);
 const state=async id=>(await pool.query('SELECT state FROM sw_csa.play_sessions WHERE id=$1',[id])).rows[0].state;
 const open=async(id,game)=>{const c=await pool.connect();try{await c.query('BEGIN');await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[JSON.stringify(['nextwin-play',account,user])]);await runtime.endActive(c,account,user,id,game);await c.query("UPDATE sw_csa.play_sessions SET state='active' WHERE id=$1",[id]);await c.query('COMMIT');}catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}};
 try{
  await pool.query(createTables+activeFixtures+LEGACY_PLAY_INDEX_SQL);
  await t.test('exact new index is prepared online while legacy behavior remains unchanged',async()=>{
   await pool.query(CREATE_PER_GAME_INDEX_SQL);
   assert.deepEqual((await pool.query(PER_GAME_INDEX_STATUS_SQL)).rows[0],{legacy:true,present:true,valid:true});
   assert.deepEqual((await pool.query(PER_GAME_MODE_SQL)).rows[0],{legacy:true,ready:false});
   await add('old-pending-a','game_a');await add('old-pending-b','game_b');
   await runtime.endPending(pool,account,user,'game_a');
   assert.equal(await state('old-pending-a'),'ended');assert.equal(await state('old-pending-b'),'ended');
   await add('old-active-a','game_a','active');await add('old-active-b','game_b');
   await open('old-active-b','game_b');assert.equal(await state('old-active-a'),'ended');
   await pool.query("UPDATE sw_csa.play_sessions SET state='ended'");
  });
  await t.test('after separate activation, pending and active games no longer retire a different game',async()=>{
   await pool.query(DROP_LEGACY_PLAY_INDEX_SQL);
   assert.deepEqual((await pool.query(PER_GAME_MODE_SQL)).rows[0],{legacy:false,ready:true});
   await add('pending-a','game_a');await add('pending-b','game_b');
   await runtime.endPending(pool,account,user,'game_a');
   assert.equal(await state('pending-a'),'ended');assert.equal(await state('pending-b'),'pending');
   await add('active-a','game_a');await open('active-a','game_a');await open('pending-b','game_b');
   assert.equal(await state('active-a'),'active');assert.equal(await state('pending-b'),'active');
  });
  await t.test('one stable mapping survives missing game context without choosing an arbitrary game',async()=>{
   const read=game=>pool.query(STABLE_PLAYER_SCOPE_SQL,[account,stable,'ETB',game]);
   const unknown=await read(null);assert.equal(unknown.rowCount,1);assert.equal(unknown.rows[0].user_id,user);assert.equal(unknown.rows[0].play_id,null);
   assert.equal((await read('game_a')).rows[0].play_id,'active-a');
   assert.equal((await read('game_b')).rows[0].play_id,'pending-b');
   assert.equal((await read('unknown_game')).rows[0].play_id,null);
   assert.equal((await pool.query(STABLE_PLAYER_SCOPE_SQL,['foreign',stable,'ETB',null])).rowCount,0);
   assert.equal((await pool.query(STABLE_PLAYER_SCOPE_SQL,[account,stable,'USD',null])).rowCount,0);
  });
  await t.test('simultaneous same-game opens retain one active game without touching another game',async()=>{
   await add('race-a-one','game_a');await add('race-a-two','game_a');
   await Promise.all([open('race-a-one','game_a'),open('race-a-two','game_a')]);
   const live=await pool.query("SELECT id,game_id FROM sw_csa.play_sessions WHERE state='active' ORDER BY game_id");
   assert.equal(live.rowCount,2);assert.equal(live.rows.filter(x=>x.game_id==='game_a').length,1);
   assert.equal(await state('pending-b'),'active');
   await assert.rejects(add('illegal-duplicate','game_b','active'),e=>e.code==='23505');
   await add('ended-duplicate','game_b','ended');
  });
  await t.test('repeat bootstrap cannot silently restore the old single-game index',async()=>{
   await pool.query(repeatSafeWalletDdl(LEGACY_PLAY_INDEX_SQL));
   assert.deepEqual((await pool.query(PER_GAME_MODE_SQL)).rows[0],{legacy:false,ready:true});
   assert.equal((await pool.query("SELECT count(*)::int n FROM sw_csa.play_sessions WHERE state='active'")).rows[0].n,2);
  });
  await t.test('wrong index shape fails closed instead of ending live games',async()=>{
   await pool.query('DROP INDEX CONCURRENTLY sw_csa.csa_one_active_game_v1');
   await pool.query('CREATE INDEX csa_one_active_game_v1 ON sw_csa.play_sessions(account_id,user_id,game_id)');
   assert.deepEqual((await pool.query(PER_GAME_INDEX_STATUS_SQL)).rows[0],{legacy:false,present:true,valid:false});
   await assert.rejects(runtime.endPending(pool,account,user,'game_a'),e=>e.code==='PLAY_SESSION_UNAVAILABLE'&&e.status===503);
   await assert.rejects(runtime.endActive(pool,account,user,'some-other-id','game_a'),e=>e.code==='PLAY_SESSION_UNAVAILABLE');
   assert.equal((await pool.query("SELECT count(*)::int n FROM sw_csa.play_sessions WHERE state='active'")).rows[0].n,2);
  });
 }finally{await isolated.close();}
});

test('background preparer adds only the exact index and never activates the migration',async()=>{
 const isolated=await isolatedDatabase('per_game_prepare'),{pool}=isolated,logs=[];
 const createPool=()=>new pg.Pool({connectionString:pool.options.connectionString,max:1,connectionTimeoutMillis:1000});
 try{
  await pool.query(createTables+LEGACY_PLAY_INDEX_SQL);
  await prepareMultiGameIndex(createPool,event=>logs.push(event));
  assert.deepEqual((await pool.query(PER_GAME_INDEX_STATUS_SQL)).rows[0],{legacy:true,present:true,valid:true});
  assert.equal(logs.at(-1).event,'csa_per_game_index_prepared');assert.equal(logs.at(-1).activationPerformed,false);
  await prepareMultiGameIndex(createPool,event=>logs.push(event));assert.equal(logs.at(-1).alreadyPresent,true);
  await pool.query('DROP INDEX CONCURRENTLY sw_csa.csa_one_active_game_v1');
  await pool.query("CREATE UNIQUE INDEX csa_one_active_game_v1 ON sw_csa.play_sessions(account_id,user_id,game_id) WHERE state='pending'");
  await prepareMultiGameIndex(createPool,event=>logs.push(event));
  assert.equal(logs.at(-1).event,'csa_per_game_index_preparation_failed');assert.equal(logs.at(-1).code,'EXISTING_INDEX_MISMATCH');
  assert.equal((await pool.query(PER_GAME_INDEX_STATUS_SQL)).rows[0].legacy,true);
 }finally{await isolated.close();}
});

test('index-preparation contention does not create, drop, activate or expose database errors',async()=>{
 const statements=[],logs=[];let released=false,ended=false;
 const client={async query(sql){statements.push(sql);if(sql===PER_GAME_INDEX_STATUS_SQL)return{rowCount:1,rows:[{legacy:true,present:false,valid:false}]};if(sql.includes('pg_try_advisory_lock'))return{rows:[{locked:false}]};return{rows:[]};},release(){released=true;}};
 await prepareMultiGameIndex(()=>({connect:async()=>client,end:async()=>{ended=true;}}),e=>logs.push(e));
 assert.equal(logs.at(-1).reason,'ANOTHER_PREPARER');assert(released&&ended);
 assert(!statements.some(s=>/CREATE|DROP|INSERT|UPDATE|DELETE|BEGIN/i.test(s)));
});

test('private runtime patch refuses drift and keeps original money, alias and logout logic',()=>{
 assert.throws(()=>patchPrivateWallet('not the verified private runtime'),/UNVERIFIED_RUNTIME/);
 if(!process.env.SUPERWIN_PRIVATE_WALLET_SOURCE)return;
 const source=readFileSync(process.env.SUPERWIN_PRIVATE_WALLET_SOURCE,'utf8'),patched=patchPrivateWallet(source);
 for(const anchor of [LEGACY_PLAY_INDEX_SQL,'UPDATE sw_csa.play_sessions SET state=\'ended\' WHERE account_id=$1 AND user_id=$2 AND auth_hash=$3 AND state IN(\'pending\',\'active\')',
  'N?Fr:z.mapping','D=Xt(t,E.transaction_id);'])assert(source.includes(anchor)&&patched.includes(anchor));
 const transfer=source.match(/transfer:`([\s\S]*?)`,journal:/)?.[1];assert(transfer&&patched.includes(transfer));
 assert(patched.includes('await swEndPendingGame(_,e,y,s.game_id)'));
 assert(patched.includes('await swEndActiveGame(_,e,y,I.id,I.game_id)'));
 assert(patched.includes('E=Number((await _.query("UPDATE sw_csa.play_sessions SET state=\'active\',expires=$2 WHERE id=$1 RETURNING expires",[I.id,E])).rows[0].expires)'));
 assert(patched.includes('if(grant.rowCount===1)journalPlayId=grant.rows[0].play_session_id'));
 assert(patched.includes('if(stablePlayer)journalPlayId=M.play_session_id'));
});
