import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import pg from 'pg';
import {dailySchema,refreshDaily,payDaily} from './daily-tournaments.mjs';
import {createControlCenter} from './control-center.mjs';
import {createWalletActivity} from './wallet-activity.mjs';

test('daily tournaments use only an explicitly funded pool and settled ETB rounds',async t=>{
 const url=new URL('postgres://postgres:csa-local-test-only@127.0.0.1:55432/csa_qa');
 const admin=new pg.Pool({connectionString:url.href});
 const db='daily_'+randomUUID().replaceAll('-','');
 await admin.query('CREATE DATABASE '+db);url.pathname='/'+db;
 const pool=new pg.Pool({connectionString:url.href});
 t.after(async()=>{await pool.end();await admin.query('DROP DATABASE '+db);await admin.end()});
 const start=Date.parse('2027-01-05T00:00:00+03:00'), DAY=86400000;
 let at=start-DAY;
 const api=createControlCenter({pool,env:{CSA_KEY_ID:'acct'},now:()=>at,onError:x=>console.error(x)});
 const player=createWalletActivity({pool,account:'acct',now:()=>at});
 async function call(data,token='a',origin='https://agentsystem.superwinn.net'){
  const r=await api(new Request('https://agentsystem.superwinn.net/api/control-center?section=daily-tournaments',{method:data?'POST':'GET',headers:{origin,cookie:'sw_session='+token.repeat(64),'content-type':'application/json'},body:data&&JSON.stringify(data)}));
  return {status:r.status,...await r.json()};
 }
 async function view(day='',token='c'){
  const r=await player(new Request('https://superwinn.net/api/csa/activity?scope=tournament'+(day?'&day='+day:''),{headers:{cookie:'sw_session='+token.repeat(64)}}));
  return {status:r.status,...await r.json()};
 }
 async function run(fn){
  const c=await pool.connect();try{await c.query('BEGIN');const value=await fn(c,'acct',at);await c.query('COMMIT');return value}
  catch(e){await c.query('ROLLBACK');throw e}finally{c.release()}
 }
 const q=(s,args)=>pool.query(s,args),balance=async id=>Number((await q('SELECT balance FROM sw_rebuild.wallets WHERE id=$1',[id])).rows[0].balance);
 await q(`CREATE SCHEMA sw_rebuild;CREATE SCHEMA sw_csa;
 CREATE TABLE sw_rebuild.users(id text PRIMARY KEY,username text,role text,status text,public_id bigint);
 CREATE TABLE sw_rebuild.sessions(token text PRIMARY KEY,user_id text,expires bigint);
 CREATE TABLE sw_rebuild.wallets(id text PRIMARY KEY,balance bigint CHECK(balance>=0));
 CREATE FUNCTION sw_rebuild.sw_live_touch(text[]) RETURNS void LANGUAGE SQL AS $$ SELECT $$;
 CREATE FUNCTION sw_rebuild.sw_live_user_change() RETURNS trigger LANGUAGE plpgsql AS $$
 BEGIN PERFORM sw_live_touch(ARRAY[NEW.id]); RETURN NEW; END $$;
 CREATE TRIGGER wallet_live_change AFTER UPDATE ON sw_rebuild.wallets FOR EACH ROW EXECUTE FUNCTION sw_rebuild.sw_live_user_change();
 CREATE TABLE sw_rebuild.account_limits(user_id text PRIMARY KEY,max_balance bigint);
 CREATE TABLE sw_rebuild.transfers(id text PRIMARY KEY,sender text,recipient text,amount bigint,kind text,actor text,notes text);
 CREATE TABLE sw_rebuild.ledger(transfer_id text,wallet_id text,delta bigint,PRIMARY KEY(transfer_id,wallet_id));
 CREATE TABLE sw_rebuild.audit(id bigserial PRIMARY KEY,actor text,event text,target text,details jsonb);
 CREATE TABLE sw_csa.players(account_id text,user_id text,player_id text,enabled boolean,currency text);
 CREATE TABLE sw_csa.transactions(account_id text,player_id text,user_id text,game_id text,round_id text,transaction_id text,
 original_transaction_id text,rollback boolean,movement_type text,amount_minor bigint,currency text,result_status text,transfer_id text,created_at timestamptz);
 INSERT INTO sw_rebuild.users VALUES('owner','lacaso','owner','active',100002),('agent','agent','agent','active',200002),
 ('alpha','private-name','player','active',358888),('beta','private2','player','active',426333);
 INSERT INTO sw_rebuild.wallets VALUES('owner',1000000),('alpha',0),('beta',0);
 INSERT INTO sw_csa.players SELECT 'acct',id,id,true,'ETB' FROM sw_rebuild.users WHERE role='player';
 INSERT INTO sw_rebuild.sessions VALUES(repeat('a',64),'owner',9999999999999),(repeat('b',64),'agent',9999999999999),(repeat('c',64),'alpha',9999999999999);`);
 await q(dailySchema);await q(dailySchema);
 const body={action:'fund-daily',confirmed:true,key:randomUUID(),date:'2027-01-05',days:2,currency:'ETB',budget:'40001',tiers:[[1,'20001'],[3,'10000']],total:'80002'};
 await t.test('empty schedule, no implicit award, role, origin, amount, date and tier checks',async()=>{
  assert.equal((await view()).day,null);assert.equal((await view('','a')).status,401);
  assert.equal((await view('2027-02-31')).status,400);
  assert.equal((await call()).tomorrow,body.date);
  assert.equal((await call(body,'b')).status,403);assert.equal((await call(body,'a','https://invalid.test')).status,403);
  for(const change of [{confirmed:false},{currency:'USD'},{total:'1'},{date:'2027-01-04'},{days:0},{tiers:[[0,'1']]},{budget:'0.3'},{budget:'40000'}]){
   assert.equal((await call({...body,...change})).status,400);
  }
  assert.equal((await call({...body,days:100,total:'4000100'})).error,'INSUFFICIENT_FUNDS');
  assert.equal(await run(refreshDaily),false);assert.equal(await run(payDaily),false);assert.equal(await balance('owner'),1000000);
  assert.equal((await q('SELECT * FROM sw_rebuild.transfers')).rowCount,0);
 });
 await t.test('concurrent confirmation reserves all days once and rejects overlaps',async()=>{
  const results=await Promise.all([call(body),call(body),call(body)]);
  assert.deepEqual(results.map(r=>r.replayed).sort(),[false,true,true]);
  assert.equal((await call({...body,days:1,total:body.budget})).status,409);
  assert.equal((await call({...body,date:'2027-01-06',key:randomUUID()})).error,'DATES_ALREADY_FUNDED');
  assert.equal(await balance('owner'),919998);
  assert.equal((await call()).plans.length,1);assert.equal((await view()).day.status,'Scheduled');
 });
 async function leg(user,round,stake,amount,time=100,original=null){
  const id=randomUUID();
  await q('INSERT INTO sw_rebuild.transfers VALUES($1,$2,$3,$4,$5,$6,NULL)',[id,stake?user:'house',stake?'house':user,amount,stake?'bet':'win',user]);
  await q(`INSERT INTO sw_csa.transactions VALUES('acct',$1,$1,'g',$2,$3,$4,$5,$6,$7,'ETB','OK',$3,$8)`,
   [user,round,id,original,!!original,stake?'debit':'credit',amount,new Date(start+time)]);
  return id;
 }
 await t.test('sum per-round ratios, matched reversals, sub-birr stakes, no lost precision or public IDs',async()=>{
  await leg('alpha','a',true,20);await leg('alpha','a',true,30);await leg('alpha','a',false,100);await leg('alpha','a',false,50);
  await leg('alpha','b',true,5);await leg('alpha','b',false,10);
  await leg('beta','a',true,300);await leg('beta','a',false,1200);
  await leg('beta','x',false,99999);await leg('beta','old',true,1,-1);await leg('beta','old',false,9999,-1);
  const old=await leg('beta','r',true,10);await leg('beta','r',false,99999);await leg('beta','r',false,10,200,old);
  const credit=await leg('beta','a',false,9999);await leg('beta','a',true,9999,150,credit);
  at=start+1000;assert.equal(await run(refreshDaily),true);
  const snapshot=await view();assert.equal(snapshot.day.status,'Live');
  assert.deepEqual(snapshot.day.rows.map(r=>[r.score,r.yours,r.player]),[['5.00',true,'358****'],['4.00',false,'426****']]);
  assert.doesNotMatch(JSON.stringify(snapshot),/alpha|beta|private|358888/);
  assert.equal(await run(payDaily),false);
 });
 await t.test('midnight close, grace, concurrent payouts, held retry, refund and exact conservation',async()=>{
  at=start+DAY;assert.equal((await view()).day.rows.length,0);
  assert.equal((await view(body.date)).day.status,'Verifying');assert.equal(await run(payDaily),false);
  await leg('beta','a',false,30,DAY+100);await leg('beta','a',false,9999,DAY+300001);
  at+=310000;
  await Promise.all([run(refreshDaily),run(refreshDaily),run(refreshDaily)]);
  const final=(await view(body.date)).day;
  assert.equal(final.status,'Final');assert.equal(final.rows[1].score,'4.10');
  await q("INSERT INTO sw_rebuild.account_limits VALUES('beta',500)");
  await Promise.all(Array.from({length:6},()=>run(payDaily)));
  assert.equal(await balance('alpha'),20001);assert.equal(await balance('beta'),0);assert.equal(await balance('owner'),929998);
  assert.equal((await call()).plans[0].held,1);
  await q("DELETE FROM sw_rebuild.account_limits");at+=300001;
  assert.equal(await run(payDaily),true);assert.equal(await run(payDaily),false);
  assert.equal(await balance('beta'),10000);assert.equal((await view(body.date)).day.rows.every(r=>r.paid),true);
  at+=DAY;await run(refreshDaily);await run(payDaily);assert.equal(await run(payDaily),false);
  assert.equal(await balance('owner'),969999);assert.equal(await balance('daily-race:'+body.key),0);
  assert.equal((await call()).plans[0].refunded,'50001');
  assert.equal((await q('SELECT transfer_id FROM sw_rebuild.ledger GROUP BY transfer_id HAVING sum(delta)<>0 OR count(*)<>2')).rowCount,0);
 });
});
