import assert from 'node:assert/strict';
import test from 'node:test';
import pg from 'pg';
import {randomUUID} from 'node:crypto';
import {createPlaySessionAdmission} from './play-session-scope.mjs';
import {historySampleSQL} from './daily-provider.mjs';
test('a Play state change and receipt FK coexist without allowing competing writes',async()=>{
 const url=new URL('postgres://postgres:csa-local-test-only@127.0.0.1:55432/csa_qa');
 const admin=new pg.Pool({connectionString:url.href,max:1}),name='qa_play_lock_'+randomUUID().replaceAll('-','');
 await admin.query('CREATE DATABASE '+name);
 url.pathname='/'+name;
 const pool=new pg.Pool({connectionString:url.href,max:4});
 const [a,b,c]=await Promise.all(Array.from({length:3},()=>pool.connect()));
 const lane={pool,queue:{run:(_,run)=>run()}};
 const admit=createPlaySessionAdmission({active:lane,launch:lane,connectionString:url.href});
 try{
  await a.query(`CREATE SCHEMA sw_csa;CREATE SCHEMA sw_support;
   CREATE TABLE sw_csa.play_sessions(id int PRIMARY KEY,account_id int,user_id int,auth_hash text,state text);
   CREATE TABLE postings(id int REFERENCES sw_csa.play_sessions(id));
   INSERT INTO sw_csa.play_sessions VALUES (1,2,3,'fixture','active');
   CREATE TABLE sw_support.round_jobs(account_id int,day date,user_id int,status text);
   CREATE TABLE sw_csa.players(user_id int,player_id text,account_id int,currency text,enabled boolean);
   CREATE TABLE sw_csa.transactions(account_id int,player_id text,user_id int,created_at timestamptz,currency text,movement_type text,result_status text,rollback boolean);
   INSERT INTO sw_support.round_jobs VALUES (2,'2026-12-19',3,'RUNNING'),(2,'2026-12-20',3,'RUNNING'),(2,'2026-12-21',3,'DONE');
   INSERT INTO sw_csa.players VALUES(3,'p',2,'ETB',true);
   INSERT INTO sw_csa.transactions VALUES (2,'p',3,'2026-12-19 21:00Z','ETB','debit','OK',false),
    (2,'p',3,'2026-12-20 21:00Z','ETB','debit','OK',false)`);
  assert.deepEqual((await a.query(historySampleSQL,[2])).rows,[{day:'2026-12-20',player_id:'p'}]);
  await a.query("UPDATE sw_csa.transactions SET rollback=true WHERE created_at<'2026-12-20 21:00Z'");
  assert.equal((await a.query(historySampleSQL,[2])).rowCount,0);
  await a.query('BEGIN; INSERT INTO postings VALUES (1)');
  await b.query("SET lock_timeout='120ms'");
  await c.query("SET lock_timeout='120ms'");
  const q='SELECT * FROM sw_csa.play_sessions WHERE id=$1 AND account_id=$2 AND user_id=$3 AND auth_hash=$4 FOR UPDATE';
  await assert.rejects(b.query(q,[1,2,3,'fixture']),{code:'55P03'});
  for(const action of ['open','heartbeat','end']){
   await b.query('BEGIN');
   const row=await admit(action,'test',()=>b.query(q,[1,2,3,'fixture']));
   assert.equal(row.rowCount,1);
   assert.equal((await admit(action,'test',()=>b.query(q,[1,2,3,'other']))).rowCount,0);
   await assert.rejects(c.query("UPDATE sw_csa.play_sessions SET state='ended' WHERE id=1"),{code:'55P03'});
   await b.query('ROLLBACK');
  }
  await a.query('ROLLBACK');
 }finally{
  for(const x of [a,b,c]){await x.query('ROLLBACK');x.release()}
  await pool.end();await admin.query('DROP DATABASE '+name);await admin.end();
 }
});
