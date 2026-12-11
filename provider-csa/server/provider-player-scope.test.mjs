import assert from 'node:assert/strict';
import test from 'node:test';
import pg from 'pg';
import {STABLE_PLAYER_SCOPE_SQL} from './wallet-stable-player.mjs';

const connectionString=process.env.CSA_QA_DATABASE_URL||'postgres://postgres:csa-local-test-only@127.0.0.1:55432/csa_qa';
if(!/^postgres:\/\/[^@]+@(?:127\.0\.0\.1|localhost):55432\/csa_qa$/.test(connectionString)) {
  throw Error('LOCAL_DISPOSABLE_CSA_DATABASE_REQUIRED');
}

test('provider Player scope remains stable across browser changes and attributes only the matching game',async t=>{
  const pool=new pg.Pool({connectionString,max:4});
  const sql=STABLE_PLAYER_SCOPE_SQL.replaceAll('sw_csa','qa_provider_scope').replaceAll('sw_rebuild','qa_provider_native');
  const read=game=>pool.query(sql,['account','stable-a','ETB',game]);
  try{
    await pool.query(`
      CREATE SCHEMA qa_provider_scope;
      CREATE SCHEMA qa_provider_native;
      CREATE TABLE qa_provider_native.users(id text PRIMARY KEY,role text,status text);
      CREATE TABLE qa_provider_scope.players(account_id text,user_id text,player_id text,currency text,enabled boolean);
      CREATE TABLE qa_provider_scope.play_sessions(
        id text,account_id text,user_id text,player_id text,currency text,
        auth_hash text,game_id text,state text,expires bigint);
      INSERT INTO qa_provider_native.users VALUES('a','player','active'),('b','player','active');
      INSERT INTO qa_provider_scope.players VALUES
        ('account','a','stable-a','ETB',true),('account','b','stable-b','ETB',true);
    `);
    await t.test('an existing provider account needs no browser grant to resolve its canonical wallet',async()=>{
      const {rows}=await read('58069');
      assert.equal(rows.length,1);
      assert.equal(rows[0].user_id,'a');
      assert.equal(rows[0].play_id,null);
      assert.equal(rows[0].status,'active');
    });
    await t.test('opening another game cannot replace the callback Player or misattribute the transaction',async()=>{
      await pool.query(`
        INSERT INTO qa_provider_scope.play_sessions VALUES
        ('grant-a','account','a','stable-a','ETB','auth-a','58059','active',9999999999999),
        ('grant-b','account','b','stable-b','ETB','auth-b','58069','active',9999999999999)
      `);
      const {rows}=await read('58069');
      assert.equal(rows[0].user_id,'a');
      assert.equal(rows[0].play_id,null);
      assert.equal((await read('58059')).rows[0].play_id,'grant-a');
      assert.equal((await read(null)).rows[0].play_id,'grant-a');
    });
    await t.test('a locked browser grant cannot stop a signed callback resolving its durable Player',async()=>{
      const browser=await pool.connect(),callback=await pool.connect();
      try{
        await browser.query('BEGIN');
        await browser.query("SELECT id FROM qa_provider_scope.play_sessions WHERE id='grant-a' FOR UPDATE");
        await callback.query("BEGIN;SET LOCAL lock_timeout='150ms';SET LOCAL statement_timeout='1000ms'");
        const result=await callback.query(sql,['account','stable-a','ETB','58059']);
        assert.equal(result.rowCount,1);
        assert.equal(result.rows[0].user_id,'a');
        assert.equal(result.rows[0].play_id,'grant-a');
        // Unrelated Players use their own mapping while the browser row is held.
        assert.equal((await read('58069')).rows[0].user_id,'a');
        const other=await pool.query(sql,['account','stable-b','ETB','58069']);
        assert.equal(other.rows[0].user_id,'b');
      }finally{
        await callback.query('ROLLBACK');await browser.query('ROLLBACK');
        callback.release();browser.release();
      }
    });
    await t.test('an in-flight callback does not lock browser heartbeat or game-close metadata',async()=>{
      const callback=await pool.connect(),browser=await pool.connect();
      try{
        await callback.query('BEGIN');
        assert.equal((await callback.query(sql,['account','stable-a','ETB','58059'])).rows[0].user_id,'a');
        await browser.query("BEGIN;SET LOCAL lock_timeout='150ms';SET LOCAL statement_timeout='1000ms'");
        const result=await browser.query("UPDATE qa_provider_scope.play_sessions SET expires=expires+60000 WHERE id='grant-a' RETURNING id");
        assert.equal(result.rowCount,1);
      }finally{
        await browser.query('ROLLBACK');await callback.query('ROLLBACK');
        browser.release();callback.release();
      }
    });
    await t.test('account suspension and provider mapping changes still serialize against financial authorization',async()=>{
      const callback=await pool.connect(),admin=await pool.connect();
      try{
        await callback.query('BEGIN');
        await callback.query(sql,['account','stable-a','ETB','58059']);
        for(const update of ["UPDATE qa_provider_native.users SET status='blocked' WHERE id='a'",
          "UPDATE qa_provider_scope.players SET enabled=false WHERE player_id='stable-a'"]){
          await admin.query("BEGIN;SET LOCAL lock_timeout='100ms'");
          await assert.rejects(admin.query(update),error=>error.code==='55P03');
          await admin.query('ROLLBACK');
        }
      }finally{
        await admin.query('ROLLBACK');await callback.query('ROLLBACK');
        admin.release();callback.release();
      }
    });
    await t.test('closing a browser grant retains the provider mapping',async()=>{
      await pool.query("UPDATE qa_provider_scope.play_sessions SET state='ended',expires=0 WHERE id='grant-a'");
      assert.equal((await read('58059')).rows[0].user_id,'a');
      assert.equal((await read('58059')).rows[0].play_id,null);
    });
    await t.test('account and currency boundaries remain enforced; blocked status stays authoritative',async()=>{
      assert.equal((await pool.query(sql,['foreign','stable-a','ETB','58069'])).rowCount,0);
      assert.equal((await pool.query(sql,['account','stable-a','USD','58069'])).rowCount,0);
      await pool.query("UPDATE qa_provider_native.users SET status='blocked' WHERE id='a'");
      assert.equal((await read('58069')).rows[0].status,'blocked');
    });
  }finally{
    await pool.query('DROP SCHEMA IF EXISTS qa_provider_scope CASCADE;DROP SCHEMA IF EXISTS qa_provider_native CASCADE');
    await pool.end();
  }
});
