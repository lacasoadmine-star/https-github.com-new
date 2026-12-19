import test from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import {randomUUID} from 'node:crypto';
import {setupWinTime,drawWinTime,payWinTime} from './win-time.mjs';
import {createControlCenter} from './control-center.mjs';

test('Win Time is independent of provider results and survives concurrent delivery',async t=>{
 const url=new URL('postgres://postgres:csa-local-test-only@127.0.0.1:55432/csa_qa');
 const admin=new pg.Pool({connectionString:url.href});
 const db='win_time_'+randomUUID().replaceAll('-','');
 await admin.query('CREATE DATABASE '+db);url.pathname='/'+db;
 const pool=new pg.Pool({connectionString:url.href});
 let at=Date.UTC(2026,11,19,20,40),start=at+120000;
 const api=createControlCenter({pool,env:{CSA_KEY_ID:'acct'},now:()=>at,onError:x=>console.error(x)});
 async function call(body,token='a'){
  const r=await api(new Request('https://agentsystem.superwinn.net/api/control-center?section=win-time',{method:body?'POST':'GET',headers:{origin:'https://agentsystem.superwinn.net',cookie:'sw_session='+token.repeat(64),'content-type':'application/json'},body:body&&JSON.stringify(body)}));
  return {status:r.status,data:await r.json()};
 }
 async function atomic(fn){
  const c=await pool.connect();
  try{await c.query('BEGIN');await c.query("SET LOCAL search_path=pg_catalog,sw_rebuild,public");const value=await fn(c,'acct',at);await c.query('COMMIT');return value}
  catch(e){await c.query('ROLLBACK');throw e}finally{c.release()}
 }
 const plan={operation:'schedule',confirm:true,key:randomUUID(),minutes:120,rounds:2,start,prize:7000,budget:14000,floor:50000};
 try{
  await pool.query(`CREATE SCHEMA sw_rebuild;CREATE SCHEMA sw_csa;
   CREATE TABLE sw_rebuild.users(id text PRIMARY KEY,role text,status text,public_id bigint,username text);
   CREATE TABLE sw_rebuild.sessions(user_id text,token text,expires bigint);
   CREATE TABLE sw_rebuild.audit(id bigserial,actor text,event text,target text,details jsonb);
   CREATE TABLE sw_rebuild.wallets(id text PRIMARY KEY,balance bigint CHECK(balance>=0));
   CREATE TABLE sw_rebuild.ledger(transfer_id text,wallet_id text,delta bigint,PRIMARY KEY(transfer_id,wallet_id));
   CREATE TABLE sw_rebuild.transfers(id text PRIMARY KEY,sender text,recipient text,amount bigint,kind text,actor text,notes text);
   CREATE TABLE sw_rebuild.account_limits(user_id text,max_balance bigint);
   CREATE TABLE sw_rebuild.notifications(id text PRIMARY KEY,user_id text,message text);
   CREATE TABLE sw_csa.players(user_id text,account_id text,player_id text,enabled boolean,currency text);
   CREATE TABLE sw_csa.transactions(user_id text,transaction_id text,player_id text,account_id text,game_id text,round_id text,amount_minor bigint,transfer_id text,created_at timestamptz,movement_type text,rollback boolean,original_transaction_id text,currency text,result_status text);
   INSERT INTO sw_rebuild.users VALUES ('owner','owner','active',100002,'lacaso'),('staff','agent','active',5,'staff'),('other','owner','active',3,'other');
   INSERT INTO sw_rebuild.sessions VALUES ('owner',repeat('a',64),9999999999999),('staff',repeat('b',64),9999999999999),('other',repeat('c',64),9999999999999);
   INSERT INTO sw_rebuild.users SELECT i::text,'player',case when i=5 then 'blocked' else 'active' end,100+i,'user'||i FROM generate_series(1,6) i;
   INSERT INTO sw_rebuild.wallets SELECT id,0 FROM sw_rebuild.users;
   INSERT INTO sw_rebuild.wallets VALUES('house',100000);
   INSERT INTO sw_csa.players SELECT id,'acct',id,true,'ETB' FROM sw_rebuild.users WHERE role='player';`);
  await atomic(setupWinTime);await atomic(setupWinTime);
  await t.test('owner gate, invalid plans, reserve floor and role isolation',async()=>{
   assert.equal((await call(null,'d')).status,401);
   for(const token of ['b','c']){
    assert.equal((await call(null,token)).status,403);assert.equal((await call(plan,token)).status,403);
   }
   for(const x of [{prize:6999},{prize:500001},{budget:14001},{confirm:false},{start:at},{rounds:0},{recipient:'1'}])assert.equal((await call({...plan,...x})).status,400);
   assert.equal((await call({...plan,floor:90000})).status,409);
  });
  await t.test('cancellation only before start and idempotent schedule retries',async()=>{
   const id=randomUUID();
   assert.equal((await call({...plan,key:id})).status,200);
   assert.equal((await call({operation:'cancel',key:id,confirm:true})).status,200);
   const pair=await Promise.all([call(plan),call(plan)]);
   assert(pair.every(x=>x.status===200));assert.equal(pair.filter(x=>x.data.replayed).length,1);
   assert.equal((await call({...plan,budget:7000})).status,409);
   assert.equal((await call({...plan,key:randomUUID()})).status,409);
   at=start;assert.equal((await call({operation:'cancel',key:plan.key,confirm:true})).status,409);
  });
  const end=start+7200000;
  for(const [i,p] of ['1','1','2','3','4','5','6'].entries()){
   await pool.query("INSERT INTO sw_csa.transactions VALUES($1,$2,$1,'acct','game',$2,100,$2,$3,'debit',false,null,'ETB','OK')",[p,'t'+i,new Date(p==='6'?end:start)]);
  }
  await pool.query("INSERT INTO sw_csa.transactions VALUES('4','reversal','4','acct','game','t4',100,'r',now(),'credit',true,'t4','ETB','OK')");
  await t.test('one entry per player, unique persisted winners, reversal and boundary exclusions',async()=>{
   at=end+59999;assert.equal(await atomic(drawWinTime),false);at++;
   assert.equal((await Promise.all([atomic(drawWinTime),atomic(drawWinTime)])).filter(Boolean).length,1);
   const d=(await call()).data.rows.find(x=>x.campaign===plan.key&&x.sequence===1);
   assert.equal(d.entrants,3);assert.equal(d.winners,2);
   const w=(await pool.query('SELECT recipient FROM sw_csa.win_time_awards_v1')).rows;
   assert.equal(new Set(w.map(x=>x.recipient)).size,2);assert(w.every(x=>['1','2','3'].includes(x.recipient)));
  });
  await t.test('reserve shortfall retains selected recipients and produces no partial transfers',async()=>{
   await pool.query("UPDATE sw_rebuild.wallets SET balance=55000 WHERE id='house'");
   await atomic(payWinTime);await atomic(payWinTime);
   assert.equal((await pool.query('SELECT * FROM sw_rebuild.transfers')).rowCount,0);
   assert.equal((await pool.query("SELECT * FROM sw_csa.win_time_awards_v1 WHERE hold='RESERVE'")).rowCount,2);
   await pool.query("UPDATE sw_rebuild.wallets SET balance=100000 WHERE id='house';UPDATE sw_csa.win_time_awards_v1 SET retry_at=now()");
  });
  await t.test('parallel retries and restart, no extra payments or writes to game results',async()=>{
   await Promise.all(Array.from({length:10},()=>atomic(payWinTime)));
   at=end+7200000+60000;await atomic(drawWinTime);await atomic(payWinTime);
   assert.equal(await atomic(payWinTime),false);
   const report=(await call()).data;
   assert.equal(report.reserve,'79000');assert.equal(report.rows.filter(x=>x.state==='complete').length,2);
   assert.equal((await pool.query('SELECT * FROM sw_rebuild.notifications')).rowCount,3);
   assert.equal((await pool.query('SELECT * FROM sw_csa.transactions')).rowCount,8);
   assert.equal((await pool.query("SELECT * FROM sw_rebuild.transfers WHERE sender='house' AND kind='win_time_bonus' AND amount=7000")).rowCount,3);
   assert.equal((await pool.query('SELECT transfer_id FROM sw_rebuild.ledger GROUP BY transfer_id HAVING sum(delta)<>0 OR count(*)<>2')).rowCount,0);
   assert.equal((await pool.query("SELECT sum(balance)::text AS total FROM sw_rebuild.wallets")).rows[0].total,'100000');
  });
 }finally{await pool.end();await admin.query('DROP DATABASE '+db);await admin.end()}
});
