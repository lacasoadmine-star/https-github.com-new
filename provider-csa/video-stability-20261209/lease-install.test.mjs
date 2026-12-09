import test from'node:test';import assert from'node:assert/strict';import pg from'../server/node_modules/pg/lib/index.js';import{installActivePlayLease,activePlayLeaseIsCurrent}from'../server/active-play-lease.mjs';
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
}finally{await pool.end();await root.query('DROP DATABASE '+database);await root.end();}
