import assert from 'node:assert/strict';
import test from 'node:test';
import pg from 'pg';
import {STABLE_PLAYER_SCOPE_SQL} from './wallet-stable-player.mjs';

const connectionString=process.env.CSA_QA_DATABASE_URL||'postgres://postgres:csa-local-test-only@127.0.0.1:55432/csa_qa';
if(!/^postgres:\/\/[^@]+@(?:127\.0\.0\.1|localhost):55432\/csa_qa$/.test(connectionString)) {
  throw Error('LOCAL_DISPOSABLE_CSA_DATABASE_REQUIRED');
}

test('provider Player scope remains stable across browser changes and attributes only the matching game',async t=>{
  const pool=new pg.Pool({connectionString,max:2});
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
