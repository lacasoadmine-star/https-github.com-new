import test from'node:test';import assert from'node:assert/strict';import pg from'../server/node_modules/pg/lib/index.js';import{portalInstallQuery,PERSISTENT_PORTAL_SQL,repairPortalInstallRuntime}from'../native-runtime/portal-session-install.mjs';
if(process.env.CSA_LOCAL_FINANCE_FIXTURES!=='1')throw Error('LOCAL_FINANCE_FIXTURE_OPT_IN_REQUIRED');
const database='csa_video_portal_'+process.pid+'_qa',base='postgres://postgres:csa-local-test-only@127.0.0.1:55432/',root=new pg.Pool({connectionString:base+'postgres',max:1});await root.query('CREATE DATABASE '+database);
const pool=new pg.Pool({connectionString:base+database,max:2});
try{await pool.query('CREATE SCHEMA sw_rebuild;CREATE TABLE sw_rebuild.users(id text,role text,status text);CREATE TABLE sw_rebuild.sessions(token text,user_id text,expires bigint)');
 await test('native rolling boot retains exact portal policy without repeating session DDL or updating existing sessions',async()=>{
  await portalInstallQuery(pool,PERSISTENT_PORTAL_SQL);const blocker=await pool.connect();try{await blocker.query('BEGIN;LOCK TABLE sw_rebuild.sessions IN ACCESS SHARE MODE');await portalInstallQuery(pool,PERSISTENT_PORTAL_SQL);}finally{await blocker.query('ROLLBACK');blocker.release();}
  await pool.query("INSERT INTO sw_rebuild.users VALUES('fixture','player','active')");await pool.query("INSERT INTO sw_rebuild.sessions VALUES('fixture','fixture',$1)",[Date.now()+3600000]);assert.equal((await pool.query('SELECT expires FROM sw_rebuild.sessions')).rows[0].expires,'253402300799000');
  const request={text:'SELECT $1::text AS message',values:['unchanged']};assert.equal((await portalInstallQuery(pool,request)).rows[0].message,'unchanged');
  await pool.query('ALTER TABLE sw_rebuild.sessions DISABLE TRIGGER persistent_portal_session_v1');await portalInstallQuery(pool,PERSISTENT_PORTAL_SQL);assert.equal((await pool.query("SELECT tgenabled FROM pg_trigger WHERE tgname='persistent_portal_session_v1'")).rows[0].tgenabled,'O');
 });
 await test('only the original native database query adapter gains the exact-statement installer guard',()=>{
  const source='prefix;return{query:(i,s)=>r.query(i,s),async transaction(i){return i}};suffix',next=repairPortalInstallRuntime(source);assert(next.endsWith('return{query:(i,s)=>swPortalInstallQuery(r,i,s),async transaction(i){return i}};suffix'));assert.throws(()=>repairPortalInstallRuntime(next),/SOURCE_CHANGED/);
 });
}finally{await pool.end();await root.query('DROP DATABASE '+database);await root.end();}
