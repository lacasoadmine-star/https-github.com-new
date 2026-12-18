import test from'node:test';import assert from'node:assert/strict';import pg from'../server/node_modules/pg/lib/index.js';import{installActivePlayLease,activePlayLeaseIsCurrent,ACTIVE_PLAY_FUNCTION_SQL}from'../server/active-play-lease.mjs';
if(process.env.CSA_LOCAL_FINANCE_FIXTURES!=='1')throw Error('LOCAL_FINANCE_FIXTURE_OPT_IN_REQUIRED');
const database='csa_video_lease_'+process.pid+'_qa',base='postgres://postgres:csa-local-test-only@127.0.0.1:55432/',root=new pg.Pool({connectionString:base+'postgres',max:1});await root.query('CREATE DATABASE '+database);
const createPool=()=>new pg.Pool({connectionString:base+database,max:1}),pool=createPool();
try{await pool.query('CREATE SCHEMA sw_csa;CREATE SCHEMA sw_rebuild;CREATE TABLE sw_rebuild.users(id text,role text,status text);CREATE TABLE sw_rebuild.sessions(token text,user_id text,expires bigint);CREATE TABLE sw_csa.play_sessions(id text,user_id text,auth_hash text,currency text,state text,expires bigint)');
 await test('rolling lease install recognizes exact trigger and performs no session-table DDL while a game holds a read lock',async()=>{
  await installActivePlayLease(createPool,()=>{});assert(await activePlayLeaseIsCurrent(pool));
  const blocker=await pool.connect();const events=[];try{await blocker.query('BEGIN;LOCK TABLE sw_csa.play_sessions IN ACCESS SHARE MODE');
   await installActivePlayLease(createPool,event=>events.push(event));assert.equal(events[0].event,'csa_active_play_lease_current');assert.equal(events[0].sessionTableDdl,false);
  }finally{await blocker.query('ROLLBACK');blocker.release();}
  await pool.query('ALTER TABLE sw_csa.play_sessions DISABLE TRIGGER csa_active_play_lease_v1');assert.equal(await activePlayLeaseIsCurrent(pool),false);await installActivePlayLease(createPool,()=>{});assert(await activePlayLeaseIsCurrent(pool));
 });
 await test('the deployed login-bound function upgrades without session-table DDL or bulk session rewrites',async()=>{
  const old=ACTIVE_PLAY_FUNCTION_SQL.replace('NEW.expires := least(canonical_expires,at_ms+3600000);','NEW.expires := canonical_expires;');
  await pool.query(old);assert.equal(await activePlayLeaseIsCurrent(pool),false);
  const until=Date.now()+7*86400000,login='c'.repeat(64),authHash=(await import('node:crypto')).createHash('sha256').update(login).digest('hex');
  await pool.query("INSERT INTO sw_rebuild.users VALUES('player','player','active');");
  await pool.query('INSERT INTO sw_rebuild.sessions VALUES($1,$2,$3)',[login,'player',until]);
  await pool.query("INSERT INTO sw_csa.play_sessions VALUES('same-player-game','player',$1,'ETB','active',$2)",[authHash,Date.now()+60000]);
  const before=(await pool.query('SELECT * FROM sw_csa.play_sessions')).rows;
  // A prior replica can hold a row write and table read throughout publication.
  const blocker=await pool.connect(),events=[];
  try{
   await blocker.query("BEGIN;SELECT * FROM sw_csa.play_sessions FOR UPDATE");
   await installActivePlayLease(createPool,event=>events.push(event));
   assert.equal(events[0].event,'csa_active_play_lease_upgraded');
   assert.equal(events[0].sessionTableDdl,false);assert(await activePlayLeaseIsCurrent(blocker));
   assert.deepEqual((await blocker.query('SELECT * FROM sw_csa.play_sessions')).rows,before);
  }finally{await blocker.query('ROLLBACK');blocker.release();}
  // The next original heartbeat updates the existing grant in place.
  await pool.query("UPDATE sw_csa.play_sessions SET expires=$1 WHERE id='same-player-game'",[Date.now()+60000]);
  const after=(await pool.query('SELECT * FROM sw_csa.play_sessions')).rows;
  assert.equal(after.length,1);
  assert.deepEqual(after[0],{...before[0],expires:after[0].expires});
  const remaining=Number(after[0].expires)-Date.now();
  assert(remaining>3590000&&remaining<=3600000);
 });
}finally{await pool.end();await root.query('DROP DATABASE '+database);await root.end();}
