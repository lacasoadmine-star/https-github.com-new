import test from'node:test';import assert from'node:assert/strict';import pg from'../server/node_modules/pg/lib/index.js';import{repeatSafeNativeDdl,repairNativeSchemaRuntime,repairActivityAlias}from'../native-runtime/repeat-schema.mjs';
if(process.env.CSA_LOCAL_FINANCE_FIXTURES!=='1')throw Error('LOCAL_FINANCE_FIXTURE_OPT_IN_REQUIRED');
const pool=new pg.Pool({connectionString:'postgres://postgres:csa-local-test-only@127.0.0.1:55432/csa_qa',max:2});
const ddl="CREATE TABLE IF NOT EXISTS users(id text PRIMARY KEY);\nALTER TABLE users ADD COLUMN IF NOT EXISTS first_name text;\nCREATE INDEX IF NOT EXISTS users_first_name ON users(first_name);";
try{
 await pool.query('DROP SCHEMA IF EXISTS qa_native_repeat CASCADE;CREATE SCHEMA qa_native_repeat');
 const c=await pool.connect(),blocker=await pool.connect();try{
  await c.query('SET search_path=qa_native_repeat');await blocker.query('SET search_path=qa_native_repeat');
  await test('fresh schema still installs the exact original columns/index; repeat boot cannot block active writes',async()=>{
   await c.query(repeatSafeNativeDdl(ddl));const before=(await c.query("SELECT column_name,data_type FROM information_schema.columns WHERE table_schema='qa_native_repeat' ORDER BY ordinal_position")).rows;
   await blocker.query('BEGIN;LOCK TABLE users IN ROW EXCLUSIVE MODE');
   await c.query("BEGIN;SET LOCAL lock_timeout='100ms'");await assert.rejects(c.query(ddl),e=>e.code==='55P03');await c.query('ROLLBACK');
   await c.query("BEGIN;SET LOCAL lock_timeout='100ms'");await c.query(repeatSafeNativeDdl(ddl));await c.query('COMMIT');
   assert.deepEqual((await c.query("SELECT column_name,data_type FROM information_schema.columns WHERE table_schema='qa_native_repeat' ORDER BY ordinal_position")).rows,before);
   await blocker.query('ROLLBACK');await c.query('ALTER TABLE users DROP COLUMN first_name');await c.query(repeatSafeNativeDdl(ddl));assert.equal((await c.query("SELECT count(*)::int n FROM information_schema.columns WHERE table_schema='qa_native_repeat' AND column_name='first_name'")).rows[0].n,1);
  });
  await test('PostgreSQL18 activity date alias is valid and retains the original day/count fields',async()=>{
   const sql="SELECT (TIMESTAMPTZ '2026-12-09T10:00:00Z' AT TIME ZONE 'Africa/Addis_Ababa')::date::text day,count(*) FILTER(WHERE true)::text AS completed FROM generate_series(1,2) GROUP BY 1";
   await assert.rejects(c.query(sql),e=>e.code==='42601');assert.deepEqual((await c.query(repairActivityAlias(sql))).rows,[{day:'2026-12-09',completed:'2'}]);
  });
 }finally{await c.query('ROLLBACK').catch(()=>{});await blocker.query('ROLLBACK').catch(()=>{});c.release();blocker.release();}
 await test('native repair only wraps the original migration call and fails closed on source/alias drift',()=>{
  const s='prefix;await i.query(e);for(let s of r)original;';const next=repairNativeSchemaRuntime(s);assert(next.endsWith('prefix;await i.query(swRepeatSafeNativeDdl(e));for(let s of r)original;'));assert.throws(()=>repairNativeSchemaRuntime(next),/CHANGED/);assert.throws(()=>repairActivityAlias('other'),/CHANGED/);
 });
}finally{await pool.query('DROP SCHEMA IF EXISTS qa_native_repeat CASCADE');await pool.end();}
