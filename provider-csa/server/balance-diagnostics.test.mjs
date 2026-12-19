import test from 'node:test';import assert from 'node:assert/strict';import pg from 'pg';
import {createBalanceDiagnostics} from './balance-diagnostics.mjs';
import {createHash} from 'node:crypto';
const connectionString=process.env.CSA_QA_DATABASE_URL||'postgres://postgres:csa-local-test-only@127.0.0.1:55432/csa_qa';
if(!/^postgres:\/\/[^@]+@(?:127\.0\.0\.1|localhost):55432\/csa_qa$/.test(connectionString))throw Error('LOCAL_DISPOSABLE_CSA_DATABASE_REQUIRED');
test('actual PostgreSQL rejection diagnosis distinguishes ended/expired/revoked scopes without exporting or changing player data',async()=>{
 const pool=new pg.Pool({connectionString,max:1}),logs=[],player='PRIVATE-PLAYER',token='PRIVATE-SESSION',account='PRIVATE-ACCOUNT';let at=Date.now(),queries=0;
 const wrapped={query(q){queries++;assert(q.text.startsWith('SELECT '));return pool.query({...q,text:q.text.replaceAll('sw_csa','qa_csa_diag').replaceAll('sw_rebuild','qa_native_diag')});}};
 const diagnose=createBalanceDiagnostics({pool:wrapped,accountId:account,now:()=>at,log:r=>logs.push(r)}),message={type:'balance',player_id:player,currency:'ETB'},error=()=>Response.json({status:'ERROR'});
 try{
  await pool.query(`DROP SCHEMA IF EXISTS qa_csa_diag CASCADE;DROP SCHEMA IF EXISTS qa_native_diag CASCADE;
  CREATE SCHEMA qa_csa_diag;CREATE SCHEMA qa_native_diag;
  CREATE TABLE qa_native_diag.users(id text PRIMARY KEY,role text,status text);
  CREATE TABLE qa_native_diag.sessions(token text,user_id text,expires bigint);
  CREATE TABLE qa_native_diag.wallets(id text PRIMARY KEY,balance bigint);
  CREATE TABLE qa_csa_diag.play_sessions(account_id text,provider_player_id text,player_id text,user_id text,auth_hash text,currency text,state text,expires bigint,game_id text DEFAULT 'fixture-game');
  INSERT INTO qa_native_diag.users VALUES('original','player','active');INSERT INTO qa_native_diag.wallets VALUES('original',50000);`);
  await pool.query('INSERT INTO qa_native_diag.sessions VALUES($1,$2,$3)',[token,'original',at+3600000]);
  await pool.query("INSERT INTO qa_csa_diag.play_sessions(account_id,provider_player_id,player_id,user_id,auth_hash,currency,state,expires) VALUES($1,$2,'stable-player','original',$3,'ETB','active',$4)",[account,player,token,at-1000]);
  const response=error();await diagnose(response,message);assert.deepEqual(await response.json(),{status:'ERROR'});
  assert.deepEqual(logs.at(-1),{event:'csa_rejected_balance_scope',state:'active',leaseExpired:true,nativeSessionActive:true,financialWrites:0});
  await diagnose(error(),message);assert.equal(queries,1);
  at+=60001;await diagnose(error(),{...message,player_id:'stable-player'});assert.equal(logs.at(-1).state,'active');
  at+=60001;await pool.query("UPDATE qa_csa_diag.play_sessions SET state='ended'");await diagnose(error(),message);assert.equal(logs.at(-1).state,'ended');
  at+=60001;await pool.query('UPDATE qa_csa_diag.play_sessions SET auth_hash=$1',[createHash('sha256').update(token).digest('hex')]);await diagnose(error(),message);assert.equal(logs.at(-1).nativeSessionActive,true);
  at+=60001;await pool.query('DELETE FROM qa_native_diag.sessions');await diagnose(error(),message);assert.equal(logs.at(-1).nativeSessionActive,false);
  at+=60001;await diagnose(error(),{...message,player_id:'OTHER-PRIVATE-PLAYER'});assert.equal(logs.at(-1).state,'unmapped');
  at+=60001;const before=queries;await diagnose(Response.json({status:'OK',balance:50000}),message);assert.equal(queries,before);
  at+=5001;await diagnose(error(),message);assert.equal(queries,before+1,'a successful sample must not hide the next error for a minute');
  await diagnose(error(),{...message,type:'debit',game_id:'fixture-game'});assert.deepEqual(logs.at(-1),{event:'csa_rejected_movement_scope',callbackType:'debit',state:'ended',leaseExpired:true,nativeSessionActive:false,gameMatches:true,financialWrites:0});
  at+=60001;await diagnose(error(),{...message,type:'credit',game_id:'other-game'});assert.equal(logs.at(-1).gameMatches,false);
  // The first row for a stable player may belong to another open game.
  await pool.query("UPDATE qa_csa_diag.play_sessions SET state='active'");
  await pool.query("INSERT INTO qa_csa_diag.play_sessions SELECT account_id,'other-id',player_id,user_id,auth_hash,currency,state,expires-1,'other-game' FROM qa_csa_diag.play_sessions");
  at+=60001;await diagnose(error(),{...message,type:'credit',player_id:'stable-player',game_id:'other-game'});
  assert.equal(logs.at(-1).gameMatches,true);
  at+=60001;await diagnose(error(),{...message,type:'credit',game_id:'other-game'});
  assert.equal(logs.at(-1).gameMatches,false);
  assert.doesNotMatch(JSON.stringify(logs),/PRIVATE|50000|SELECT/);
  assert.deepEqual((await pool.query('SELECT * FROM qa_native_diag.wallets')).rows,[{id:'original',balance:'50000'}]);
  assert.equal((await pool.query('SELECT count(*)::int n FROM qa_csa_diag.play_sessions')).rows[0].n,2);
 }finally{await pool.query('DROP SCHEMA IF EXISTS qa_csa_diag CASCADE;DROP SCHEMA IF EXISTS qa_native_diag CASCADE');await pool.end();}
});
