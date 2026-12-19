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

test('a positive movement needs an exact server-side grant before any posting',async()=>{
 const {swBoundGrant}=await import('./wallet-stable-player.mjs');
 const player={state:'active',play_id:'new-A',game_id:'A',expires:3600000};
 const debit={type:'debit',game_id:'A',round_id:'round'};
 const win={...debit,type:'credit',reason:'win'};
 const resolve=(m,stamp=null,ambiguous=false,t=1)=>swBoundGrant(m,player,stamp,ambiguous,t);
 assert.equal(resolve(debit),'new-A');
 assert.equal(resolve({...debit,game_id:'B'}),null);
 assert.equal(resolve({...debit,round_id:null}),null);
 assert.equal(resolve(debit,null,false,3600000),null);
 assert.equal(resolve(win,'old-A'),'old-A');
 assert.equal(resolve(win),null);
 assert.equal(resolve({...win,reason:'jackpot'}),'new-A');
 assert.equal(resolve({...win,reason:'jackpot'},null,true),null);
 assert.equal(resolve({...win,reason:'free_spins',game_id:'B'}),null);
 assert.equal(resolve({...debit,rollback:true}),null);
 assert.equal(resolve({...debit,rollback:true},'old-A'),'old-A');
});
