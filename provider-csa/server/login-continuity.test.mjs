import test from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import {ACTIVE_PLAY_LEASE_SQL} from './active-play-lease.mjs';
import {createFairBalanceQueue} from './fair-balance-queue.mjs';

if(process.env.CSA_LOCAL_FINANCE_FIXTURES!=='1')throw Error('LOCAL_FINANCE_FIXTURE_OPT_IN_REQUIRED');
const connectionString=process.env.CSA_QA_DATABASE_URL||'postgres://postgres:csa-local-test-only@127.0.0.1:55432/csa_qa';
if(!/^postgres:\/\/[^@]+@(?:127\.0\.0\.1|localhost):55432\/csa_qa$/.test(connectionString))throw Error('LOCAL_DISPOSABLE_CSA_DATABASE_REQUIRED');

test('two games retain their own grants beyond 60 minutes while their original login remains valid',async()=>{
 const pool=new pg.Pool({connectionString,max:1});
 try{
  await pool.query(`CREATE SCHEMA qa_csa_no_idle;CREATE SCHEMA qa_native_no_idle;
   CREATE TABLE qa_native_no_idle.users(id text,role text,status text);
   CREATE TABLE qa_native_no_idle.sessions(token text,user_id text,expires bigint);
   CREATE TABLE qa_csa_no_idle.play_sessions(id text,user_id text,auth_hash text,currency text,state text,expires bigint,game_id text,player_id text);
   INSERT INTO qa_native_no_idle.users VALUES('one','player','active'),('two','player','active');`);
  const until=Date.now()+24*3600000;
  await pool.query('INSERT INTO qa_native_no_idle.sessions VALUES($1,$2,$3),($4,$5,$3)',['a'.repeat(64),'one',until,'b'.repeat(64),'two']);
  await pool.query(ACTIVE_PLAY_LEASE_SQL.replaceAll('sw_csa','qa_csa_no_idle').replaceAll('sw_rebuild','qa_native_no_idle'));
  const near=Date.now()+60000;
  await pool.query(`INSERT INTO qa_csa_no_idle.play_sessions VALUES
   ('game-a','one',$1,'ETB','active',$3,'a','stable-one'),
   ('game-b','one',$1,'ETB','active',$3,'b','stable-one'),
   ('other-player','two',$2,'ETB','active',$3,'a','stable-two')`,['a'.repeat(64),'b'.repeat(64),near]);
  const before=(await pool.query('SELECT * FROM qa_csa_no_idle.play_sessions ORDER BY id')).rows;
  const future=Date.now()+61*60000;
  assert.equal((await pool.query('SELECT count(*)::int n FROM qa_csa_no_idle.play_sessions WHERE expires>$1',[future])).rows[0].n,3);
  assert(before.every(r=>r.expires===String(until)));
  await pool.query("UPDATE qa_csa_no_idle.play_sessions SET state='ended',expires=0 WHERE id='game-a'");
  for(const id of ['game-b','other-player'])assert.deepEqual((await pool.query('SELECT * FROM qa_csa_no_idle.play_sessions WHERE id=$1',[id])).rows[0],before.find(r=>r.id===id));
 }finally{
  await pool.query('DROP SCHEMA IF EXISTS qa_csa_no_idle CASCADE;DROP SCHEMA IF EXISTS qa_native_no_idle CASCADE');
  await pool.end();
 }
});

test('accepted Play requests wait without an expiry and retain fair bounded admission',async()=>{
 const queue=createFairBalanceQueue({concurrency:1,maxWaitMs:0,maxPending:3,maxPendingPerPlayer:2});
 let release;
 const held=new Promise(resolve=>{release=resolve;}),order=[];
 const running=queue.run('one',async()=>{order.push('one-active');await held;});
 const one=queue.run('one',()=>{order.push('one-waiting');return 1;});
 const two=queue.run('two',()=>{order.push('two');return 2;});
 const three=queue.run('three',()=>{order.push('three');return 3;});
 try{
  await assert.rejects(queue.run('four',()=>assert.fail('full work ran')),/BALANCE_QUEUE_FULL/);
  await new Promise(resolve=>setTimeout(resolve,40));
  assert.equal(queue.stats().pending,3);
  assert.equal(queue.stats().timedOut,0);
 }finally{release();}
 assert.deepEqual(await Promise.all([one,two,three]),[1,2,3]);
 await running;
 assert.deepEqual(order,['one-active','two','three','one-waiting']);
 assert.equal(queue.stats().timedOut,0);
});
