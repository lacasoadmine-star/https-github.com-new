import test from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import {SETTLED_ROUND_GRANT_SQL} from './wallet-stable-player.mjs';

test('late awards follow the original player, title and debit, including after reopening',async()=>{
 const client=new pg.Client({host:'127.0.0.1',port:55432,user:'postgres',database:'csa_qa',password:'csa-local-test-only'});
 await client.connect();
 try{
  await client.query(`CREATE TEMP TABLE grants_qa(id text,account_id text,user_id text,player_id text,currency text,game_id text,state text);
    CREATE TEMP TABLE receipts_qa(account_id text,player_id text,user_id text,currency text,round_id text,game_id text,play_session_id text,
      result_status text default 'OK',movement_type text default 'debit',amount_minor int default 1,rollback boolean default false);
    INSERT INTO grants_qa VALUES ('original','a','u','p','ETB','A','ended'),('new','a','u','p','ETB','A','active'),
    ('other','a','u','p','ETB','B','active'),('foreign','a','u2','p2','ETB','A','active');
    INSERT INTO receipts_qa VALUES ('a','p','u','ETB','round','A','original'),('a','p','u','ETB','round','B','other'),
      ('a','p2','u2','ETB','round','A','foreign'),('a','p','u','ETB','wrong','A','other'),('a','p','u','ETB','wrong','A','foreign')`);
  const sql=SETTLED_ROUND_GRANT_SQL.replace('sw_csa.transactions','receipts_qa').replace('sw_csa.play_sessions','grants_qa');
  const ids=async(game,round='round')=>(await client.query(sql,['a','p',round,game,'u','ETB'])).rows.map(x=>x.play_session_id);
  assert.deepEqual(await ids('A'),['original']);
  assert.deepEqual(await ids('B'),['other']);
  assert.deepEqual(await ids('A','wrong'),[]);
  assert.deepEqual(await ids(null),[]);
  await client.query("INSERT INTO receipts_qa VALUES('a','p','u','ETB','round','A','new')");
  assert.equal((await ids('A')).length,2,'ambiguous results cannot satisfy the single-grant condition');
 }finally{await client.end();}
});
