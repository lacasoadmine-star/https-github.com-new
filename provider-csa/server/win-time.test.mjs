import {scanRounds,prepareRoundIndexes} from './win-rounds.mjs';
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
  const begin=at+120000;
  const repeat={...plan,start:begin,rounds:1,operation:'rounds',key:randomUUID(),oneIn:10,budget:21000,minutes:1};
  const scan=(...values)=>atomic((c,a,n)=>scanRounds(c,a,n,odds=>{
    assert.equal(odds,10);
    assert(values.length,'unexpected draw');
    return values.shift();
  }));
  const details=async()=> (await call()).data.rows.find(d=>d.campaign===repeat.key);
  await t.test('per-round owner permissions and online index setup, confirmed odds and budget',async()=>{
   assert(await prepareRoundIndexes(pool));assert(await prepareRoundIndexes(pool));
   assert.equal((await call(repeat,'b')).status,403);
   for(const patch of [{oneIn:1},{oneIn:null},{rounds:2},{oneIn:3.3},{oneIn:1000001},{user_id:'1'},{confirm:false}]){
    assert.equal((await call({...repeat,...patch})).status,400);
   }
   const cancelled=randomUUID();
   assert.equal((await call({...repeat,key:cancelled})).status,200);
   assert.equal((await call({operation:'cancel',key:cancelled,confirm:true})).status,200);
   const res=await Promise.all([call(repeat),call(repeat)]);
   assert(res.every(r=>r.status===200));assert.equal(res.filter(r=>r.data.replayed).length,1);
   assert.equal((await call({...repeat,oneIn:9})).status,409);
   assert.equal((await call({...plan,start:begin,key:randomUUID()})).status,409);
   at=begin;
   assert.equal((await call({operation:'cancel',key:repeat.key,confirm:true})).status,409);
   assert.equal((await details()).one_in,10);
  });
  const bet=async(id,p,game,round,ms)=>{
   await pool.query("INSERT INTO sw_rebuild.transfers(id,sender,recipient,kind,amount) VALUES($1,$2,'house','bet',100)",[id,p]);
   await pool.query("INSERT INTO sw_csa.transactions VALUES($1,$2,$1,'acct',$3,$4,100,$2,$5,'debit',false,null,'ETB','OK')",[p,id,game,round,new Date(begin+ms)]);
  };
  const reverse=(id,p,game,round,ref)=>pool.query("INSERT INTO sw_csa.transactions VALUES($1,$2,$1,'acct',$3,$4,100,$2,now(),'credit',true,$5,'ETB','OK')",[p,id,game,round,ref]);
  await t.test('live trials allow consecutive wins, mixed games, no extra chance for split bets or cancelled rounds',async()=>{
   await bet('before','1','abc','0',-1);
   await bet('round-a','1','abc','1',0);await bet('split','1','abc','1',1);
   await bet('round-b','1','abc','2',2);await bet('round-c','2','xyz','1',3);
   await bet('cancel','3','abc','3',4);await reverse('rev','3','abc','3','cancel');
   await bet('rollback','4','abc','4',5);await reverse('rev2','4','abc','4',null);
   await pool.query("INSERT INTO sw_csa.transactions VALUES('3','not-paid','3','acct','abc','6',100,'missing',$1,'debit',false,null,'ETB','OK')",[new Date(begin)]);
   await bet('blocked','5','abc','5',6);
   at=begin+8000;await scan();assert.equal((await details()).entrants,0);
   at+=1000;
   await Promise.all([scan(0,0,9),scan(0,0,9)]);
   const d=await details();assert.equal(d.entrants,3);assert.equal(d.winners,2);assert.equal(d.state,'scheduled');
   await scan();
   const before=Number((await pool.query("SELECT balance FROM sw_rebuild.wallets WHERE id='1'")).rows[0].balance);
   await atomic(payWinTime);await atomic(payWinTime);
   assert.equal(Number((await pool.query("SELECT balance FROM sw_rebuild.wallets WHERE id='1'")).rows[0].balance),before+14000);
   assert.equal((await details()).paid,2);
  });
  await t.test('award already selected on rollback is voided before payment and unused slot restored',async()=>{
   await bet('same-round','1','abc','1',1001);
   await bet('different-game','1','xyz','1',1002);
   await bet('remaining','3','xyz','1',1003);
   at+=3000;await scan(0);assert.equal((await details()).state,'drawn');
   await reverse('void','1','xyz','1','different-game');
   assert(await atomic(payWinTime));
   assert.equal((await details()).state,'scheduled');
   await scan(0);assert.equal((await details()).winners,3);
  });
  await t.test('reserved spend hard cap holds across concurrent retries, low reserve and forced insert failure',async()=>{
   await bet('over','4','def','5',5000);at+=5000;
   assert.equal(await scan(),false);
   await pool.query("UPDATE sw_rebuild.wallets SET balance=56000 WHERE id='house'");
   await atomic(payWinTime);assert.equal((await details()).held,1);
   await pool.query("UPDATE sw_rebuild.wallets SET balance=65000 WHERE id='house';UPDATE sw_csa.win_round_trial SET retry_at=now(); ALTER TABLE sw_rebuild.notifications ADD CONSTRAINT reject_test CHECK(message='') NOT VALID");
   await assert.rejects(atomic(payWinTime),{code:'23514'});
   assert.equal((await call()).data.reserve,'65000');
   await pool.query("ALTER TABLE sw_rebuild.notifications DROP CONSTRAINT reject_test");
   await Promise.all(Array.from({length:8},()=>atomic(payWinTime)));
   const d=await details();assert.equal(d.state,'complete');assert.equal(d.paid,3);assert.equal(d.held,0);
   assert.equal((await call()).data.reserve,'58000');
   assert.equal((await pool.query("SELECT * FROM sw_rebuild.transfers WHERE id LIKE 'win-round:%' AND kind='win_time_bonus'")).rowCount,3);
   assert.equal((await pool.query("SELECT * FROM sw_rebuild.transfers WHERE id LIKE 'win-round:%' AND recipient='3'")).rowCount,1);
   assert.equal((await pool.query('SELECT transfer_id FROM sw_rebuild.ledger GROUP BY transfer_id HAVING sum(delta)<>0 OR count(*)<>2')).rowCount,0);
  });
  await t.test('window closes at exact end even with zero prizes, resumes across batches and concurrent scanners',async()=>{
   const future=begin+120000;
   repeat.key=randomUUID();repeat.start=future;repeat.floor=1000;
   assert.equal((await call(repeat)).status,200);
   await pool.query("INSERT INTO sw_rebuild.transfers(id,sender,recipient,kind,amount) SELECT 'm'||n,'2','house','bet',100 FROM generate_series(1,1025) n");
   await pool.query(`INSERT INTO sw_csa.transactions
    SELECT '2','many-'||n,'2','acct','game',n::text,100,'m'||n,$1,'debit',false,null,'ETB','OK'
    FROM generate_series(1,1025) n`,[new Date(future)]);
   await bet('excluded','2','game','1026',180000);
   at=future+68000;
   const run=()=>atomic((c,a,n)=>scanRounds(c,a,n,()=>1));
   await Promise.all([run(),run()]);await run();await run();await run();
   const d=await details();assert.equal(d.entrants,1025);assert.equal(d.winners,0);assert.equal(d.state,'complete');
   assert.equal((await call()).data.reserve,'58000');
  });
  const next=()=>Math.ceil(at/60000)*60000+120000;
  const series={...repeat,key:randomUUID(),start:next(),operation:'series',minutes:0,mixed:true,threshold:200,prize:15000,budget:10000000};
  const report=async()=> (await call()).data.rows.find(d=>d.campaign===series.key);
  const stop=()=>call({operation:'stop',key:series.key,confirm:true});
  const runSeries=(fn)=>atomic((c,a,n)=>scanRounds(c,a,n,fn));
  await pool.query("UPDATE sw_rebuild.wallets SET balance=30000000 WHERE id='house'");
  await t.test('continuous mixed plans require owner approval, valid tiers and a payable cap',async()=>{
   assert.equal((await call(series,'b')).status,403);
   for(const patch of [{threshold:0},{threshold:0.5},{threshold:undefined},{mixed:false},{prize:500000},{budget:2500001},{budget:25000,threshold:null},{minutes:-1},{oneIn:1},{recipient:'1'},{confirm:false}]){
    assert.equal((await call({...series,...patch})).status,400);
   }
   const temp=randomUUID();
   assert.equal((await call({...series,key:temp,budget:20000000})).status,200);
   assert.equal((await call({operation:'cancel',key:temp,confirm:true})).status,200);
   const pair=await Promise.all([call(series),call(series)]);
   assert(pair.every(r=>r.status===200));assert.equal(pair.filter(r=>r.data.replayed).length,1);
   assert.equal((await call({...series,threshold:null})).status,409);
   assert.equal((await call({...repeat,key:randomUUID(),start:next()})).status,409);
   assert.equal((await stop()).status,409);
   assert.equal((await report()).ends,null);
  });
  await t.test('twenty consecutive eligible rounds can win independently, a miss stays a miss, higher tiers require a qualifying stake',async()=>{
   for(let i=0;i<24;i++)await bet('s'+i,i<20?'1':'3','g'+(i%3),String(i),series.start-begin+i);
   await pool.query("UPDATE sw_csa.transactions SET amount_minor=200 WHERE transaction_id IN ('s22','s23'); UPDATE sw_rebuild.transfers SET amount=200 WHERE id IN ('s22','s23')");
   at=series.start+10000;
   let count=0;
   const pick=n=>{
    if(n===10)return count++===20?1:0;
    if(count<=22){assert.equal(n,100);return count===22?99:0}
    assert.equal(n,102);return count===23?100:101;
   };
   await Promise.all([runSeries(pick),runSeries(pick)]);
   const r=await report();
   assert.equal(count,24);assert.equal(r.winners,23);assert.equal(r.entrants,24);
   assert.equal(r.allocated,'5300000');assert.equal(r.spent,'0');
   const amounts=(await pool.query('SELECT award FROM sw_csa.win_series_trial ORDER BY position')).rows.map(r=>Number(r.award));
   assert.deepEqual(amounts,[...Array(20).fill(15000),0,500000,2000000,2500000]);
   await pool.query("UPDATE sw_rebuild.wallets SET balance=1000 WHERE id='house'");
   assert(await atomic(payWinTime));assert.equal((await report()).held,1);
   await pool.query("UPDATE sw_rebuild.wallets SET balance=30000000 WHERE id='house'; UPDATE sw_csa.win_series_trial SET retry_at=now()");
   for(let i=0;i<23;i++)assert(await atomic(payWinTime));
   assert.equal((await report()).spent,'5300000');
   assert.equal((await call()).data.reserve,'24700000');
   assert.equal((await report()).state,'scheduled');
  });
  await t.test('stop takes effect at the server cutoff, preserves pending credits and excludes later stakes',async()=>{
   at+=5000;
   await bet('pre-stop','3','other','24',at-begin-1);await bet('post-stop','3','other','25',at-begin);
   assert.equal((await call({operation:'stop',key:series.key,confirm:true},'b')).status,403);
   assert.equal((await stop()).status,200);assert.equal((await stop()).data.replayed,true);
   at+=8500;await runSeries(()=>0);
   assert.equal((await report()).entrants,25);
   await atomic(payWinTime);
   const d=await report();assert.equal(d.state,'complete');assert.equal(d.stopped,true);assert.equal(d.spent,'5315000');
  });
  await t.test('budget-only plan restores a voided award, consumes the exact remaining budget and cannot overpay',async()=>{
   Object.assign(series,{key:randomUUID(),start:next(),threshold:null,budget:65000});
   assert.equal((await call(series)).status,200);
   for(let i=0;i<5;i++)await bet('cap'+i,'2','three','cap'+i,series.start-begin+i);
   at=series.start+10000;await runSeries(n=>n===10?0:n-1);
   let r=await report();assert.equal(r.allocated,'65000');assert.equal(r.winners,2);
   await reverse('capr','2','three','cap0','cap0');await atomic(payWinTime);
   r=await report();assert.equal(r.allocated,'15000');assert.equal(r.state,'scheduled');
   await runSeries(()=>0);
   for(let i=0;i<2;i++)await Promise.all([atomic(payWinTime),atomic(payWinTime)]);
   r=await report();assert.equal(r.state,'complete');assert.equal(r.spent,'65000');assert.equal(r.paid,2);
   assert.equal((await pool.query("SELECT transfer_id FROM sw_rebuild.ledger GROUP BY transfer_id HAVING sum(delta)<>0 OR count(*)<>2")).rowCount,0);
  });
  await t.test('one hour uses the exclusive end and permits unused funds',async()=>{
   Object.assign(series,{key:randomUUID(),start:next(),minutes:60,threshold:null,budget:115000});
   assert.equal((await call(series)).status,200);
   await bet('last','3','g','hour-last',series.start-begin+3599999);
   await bet('late','3','g','hour-late',series.start-begin+3600000);
   at=series.start+3608000;
   for(let i=0;i<60;i++)await runSeries(()=>0);
   await atomic(payWinTime);
   const d=await report();assert.equal(d.entrants,1);assert.equal(d.spent,'15000');assert.equal(d.state,'complete');
  });
  await t.test('fixed continuous mode uses a single cap across games and handles concurrent delivery',async()=>{
   Object.assign(series,{key:randomUUID(),start:next(),minutes:0,mixed:false,threshold:null,prize:7000,budget:14000});
   assert.equal((await call(series)).status,200);
   await bet('fixed-1','1','a','1',series.start-begin);
   await bet('fixed-2','2','b','2',series.start-begin+1);
   await bet('fixed-3','3','c','3',series.start-begin+2);
   at=series.start+9000;
   await Promise.all([runSeries(()=>0),runSeries(()=>0)]);
   await Promise.all([atomic(payWinTime),atomic(payWinTime)]);
   await atomic(payWinTime);
   const d=await report();assert.equal(d.entrants,2);assert.equal(d.spent,'14000');assert.equal(d.state,'complete');
  });
 }finally{await pool.end();await admin.query('DROP DATABASE '+db);await admin.end()}
});
