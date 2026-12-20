import {preparePaidRounds} from './winner-index.mjs';
import test from 'node:test';import assert from 'node:assert/strict';import pg from 'pg';
import {dailyRefresh,monthlyReport,readWinners,createWinnersReader,winnersProof,WINNERS_PATH,periodStart} from './winners.mjs';
const now=Date.parse('2026-12-03T10:00:00Z'),env={CSA_KEY_ID:'fixture-account',CSA_SECRET:'fixture-read-only-secret'},ts=String(now/1000);
const request=(query='?period=month',options={})=>new Request('https://wallet.test'+WINNERS_PATH+query,{method:options.method||'GET',headers:{'x-sw-winners-time':options.ts||ts,'x-sw-winners-proof':options.proof||winnersProof(env.CSA_SECRET,options.ts||ts,WINNERS_PATH+query)}});
test('winner reads require a fresh path-bound proof and accept no mutation or arbitrary query',async()=>{
 let calls=0;const handle=createWinnersReader({pool:{connect(){calls++;throw Error('Must not access SQL');}},env,now:()=>now});
 for(const r of[request('?period=month',{method:'POST'}),request('?period=year'),request('?period=day&limit=100'),request('?period=day&period=month'),request('?period=day',{ts:String(now/1000-31)}),request('?period=day',{proof:'0'.repeat(64)})])assert.equal((await handle(r)).status,404);
 assert.equal(calls,0);
});
test('day and month start follow the GMT+3 dates shown in the recordings',()=>{
 assert.equal(periodStart('day',Date.parse('2026-12-02T22:00:00Z')).toISOString(),'2026-12-02T21:00:00.000Z');
 assert.equal(periodStart('month',Date.parse('2026-11-30T22:00:00Z')).toISOString(),'2026-11-30T21:00:00.000Z');
 assert.equal(periodStart('week',Date.parse('2027-01-01T21:00:00Z')).toISOString(),'2026-12-26T21:00:00.000Z');
});
test('settled payouts on actual disposable PostgreSQL exclude reversals, other accounts and non-game credit',async()=>{
 const admin=new pg.Pool({connectionString:'postgres://postgres:csa-local-test-only@127.0.0.1:55432/postgres',max:1});
 if(!(await admin.query("SELECT 1 FROM pg_database WHERE datname='winners_qa'")).rowCount)await admin.query('CREATE DATABASE winners_qa');await admin.end();
 const url='postgres://postgres:csa-local-test-only@127.0.0.1:55432/winners_qa';if(!url.endsWith('@127.0.0.1:55432/winners_qa'))throw Error('LOCAL_WINNERS_DATABASE_REQUIRED');
 const pool=new pg.Pool({connectionString:url,max:2});
 try{
  await pool.query(`DROP SCHEMA IF EXISTS sw_csa CASCADE;DROP SCHEMA IF EXISTS sw_rebuild CASCADE;CREATE SCHEMA sw_rebuild;CREATE SCHEMA sw_csa;
  CREATE TABLE sw_rebuild.users(id text PRIMARY KEY,public_id integer,role text,status text);
  CREATE TABLE sw_rebuild.transfers(id text PRIMARY KEY,recipient text,amount bigint,kind text);
  CREATE TABLE sw_csa.transactions(account_id text,transaction_id text,player_id text,user_id text,currency text,movement_type text,amount_minor bigint,rollback boolean,game_id text,round_id text,result_status text,transfer_id text,created_at timestamptz,original_transaction_id text);
  INSERT INTO sw_rebuild.users VALUES('p','33641112','player','active'),('other','100002','owner','active');`);
  const eventsIndex=[];
  for(let run=0;run<2;run++)await preparePaidRounds(()=>new pg.Pool({connectionString:url,max:1}),e=>eventsIndex.push(e));
  assert.deepEqual(eventsIndex.map(e=>e.valid),[true,true]);
  assert.equal((await pool.query("SELECT count(*)::int n FROM pg_index WHERE indexrelid='sw_csa.csa_paid_rounds_v1'::regclass AND indisvalid")).rows[0].n,1);
  let i=0;const credit=async({account='fixture-account',amount=10000,user='p',round,rollback=false,kind='win',when='2026-12-03T09:00:00Z',movement='credit',status='OK',game='69562',original=null}={})=>{
   const id='fixture-'+ ++i;await pool.query('INSERT INTO sw_rebuild.transfers VALUES($1,$2,$3,$4)',[id,user,amount,kind]);
   await pool.query('INSERT INTO sw_csa.transactions VALUES($1,$2,$3,$4,\'ETB\',$5,$6,$7,$8,$9,$10,$2,$11,$12)',[account,id,user,user,movement,amount,rollback,game,round||id,status,when,original]);return id;
  };
  await credit({amount:40000,round:'real-round'});await credit({amount:10000,round:'real-round'});
  await credit({amount:60000,round:'older-round',when:'2026-12-01T12:00:00Z'});
  await credit({amount:999999,round:'reversed'});await credit({amount:999999,round:'reversed',rollback:true,movement:'debit'});
  await credit({amount:999999,account:'foreign'});await credit({amount:999999,kind:'admin_credit_allocation'});await credit({amount:999999,user:'other'});
  await credit({amount:999999,when:'2026-11-30T20:59:59Z'});await credit({amount:999999,when:'2026-12-04T00:00:00Z'});
  const month=await readWinners(pool,{accountId:env.CSA_KEY_ID,period:'month',now});assert.deepEqual(month.winners.map(w=>w.amount_minor),[60000,50000]);assert(month.winners.every(w=>w.player==='33****112'));
  const recent=await readWinners(pool,{accountId:env.CSA_KEY_ID,period:'month',order:'recent',now});
 assert.equal(recent.order,'recent');assert.deepEqual(recent.winners.map(w=>w.amount_minor),[50000,60000]);
 const lifetime=await readWinners(pool,{accountId:env.CSA_KEY_ID,period:'all',now});
 assert.deepEqual(lifetime.winners.map(w=>w.amount_minor),[999999,60000,50000]);
 const day=await readWinners(pool,{accountId:env.CSA_KEY_ID,period:'day',now});assert.deepEqual(day.winners.map(w=>w.amount_minor),[]);assert.doesNotMatch(JSON.stringify(day),/user_id|username|email|phone|balance|session/);
  for(const period of ['day','month']){
   const dedicated=new pg.Pool({connectionString:url,max:1,application_name:period==='day'?'sw_day_readonly':'sw_top_readonly',
    options:'-c default_transaction_read_only=on -c statement_timeout=15000ms -c lock_timeout=750ms -c work_mem=48MB -c max_parallel_workers_per_gather=0 -c jit=off -c join_collapse_limit=1'});
   try{
    const view=await readWinners(dedicated,{accountId:env.CSA_KEY_ID,period,order:'both',now});
    assert.deepEqual(view.biggest,period==='day'?day:month);
    if(period==='month')assert.deepEqual(view.recent,recent);
    assert.equal((await dedicated.query('SHOW transaction_read_only')).rows[0].transaction_read_only,'on');
   }finally{await dedicated.end();}
  }
  let connects=0;const counted={connect:async()=>{connects++;return pool.connect();}},handle=createWinnersReader({pool:counted,env,now:()=>now});const responses=await Promise.all(Array.from({length:10},()=>handle(request())));assert(responses.every(r=>r.status===200));assert.equal(connects,1);
  // A round number can recur for another game or Player. A referenced
  // reversal applies only to its own transfer, even for split prizes.
  await pool.query("INSERT INTO sw_rebuild.users VALUES('second',72438901,'player','active')");
  await credit({game:'A',round:'shared',amount:25000});
  await credit({game:'B',round:'shared',amount:18000});
  await credit({game:'B',round:'shared',amount:18000,rollback:true,movement:'debit'});
  await credit({game:'B',round:'shared',amount:23000,user:'second'});
  const part=await credit({game:'C',round:'parts',amount:20000});
  await credit({game:'C',round:'parts',amount:13000});
  await credit({game:'C',round:'parts',amount:20000,rollback:true,movement:'debit',original:part});
  await credit({game:'D',round:'unresolved',amount:55000});
  await credit({game:null,round:'unresolved',amount:55000,rollback:true,movement:'debit'});
  await credit({game:'A',round:'shared',amount:25000,rollback:true,movement:'debit',account:'elsewhere'});
  await credit({game:'A',round:'shared',amount:25000,rollback:true,movement:'debit',status:'ERROR'});
  await credit({game:'E',round:'refunded-bet',amount:8000});
  await credit({game:'E',round:'refunded-bet',amount:8000,rollback:true,movement:'credit'});
  const oldWin=await credit({game:'F',round:'known-receipt',amount:70000});
  await credit({game:null,round:'missing-original-round',amount:70000,rollback:true,movement:'debit',original:oldWin});
  for(const [period,order] of [['day','biggest'],['month','recent'],['all','biggest']]){
   const result=await readWinners(pool,{accountId:env.CSA_KEY_ID,period,order,now});
   assert.deepEqual(result.winners.filter(w=>['A','B','C','D','E','F'].includes(w.game_id)).map(w=>[w.game_id,w.player,w.amount_minor]),
    period==='day'?[]:[['A','33****112',25000],['B','72****901',23000],['C','33****112',13000],['E','33****112',8000]],period);
  }
  let clock=now;
  const events=[],monthly=monthlyReport({pool,accountId:env.CSA_KEY_ID,now:()=>clock,log:x=>events.push(x)});
  assert.equal(monthly.read('recent'),null);
  await Promise.all(Array.from({length:10},()=>monthly.refresh()));
  assert.equal(events.length,1);assert.equal(events[0].event,'sw_month_ready');
  for(const order of ['biggest','recent']){
   const direct=await readWinners(pool,{accountId:env.CSA_KEY_ID,period:'month',order,now});
   assert.deepEqual(monthly.read(order),direct);
  }
  clock+=90000;assert.equal(monthly.read('biggest'),null);
  clock=Date.parse('2026-12-31T20:59:59Z');await monthly.refresh();
  clock+=1000;assert.equal(monthly.read('recent'),null);
  // Include the first second of seven local dates. Count users separately
  // and combine split receipts only within the period. Ignore reversed wins.
  const boundary=+periodStart('week',now);
  for(const when of [boundary-1,boundary])await credit({game:'A',round:'edge',amount:54000,when:new Date(when).toISOString()});
  await credit({game:'A',round:'edge',amount:12000,user:'second',when:new Date(now-500000).toISOString()});
  const board=async query=>{
   const r=await handle(request(query));
   assert.equal(r.status,200);
   const body=await r.json();
   assert.doesNotMatch(JSON.stringify(body),/round_id|user_id|transfer_id|public_id|transaction_id|33641112|72438901/);
   return body;
  };
  const weekly=await board('?period=week');
  assert.deepEqual(weekly.winners.map(w=>w.amount_minor),[999999,60000,54000,50000,25000,23000,13000,12000,8000]);
  const countBefore=connects;
  const [seven,all]=await Promise.all(['week','all'].map(p=>board('?period='+p+'&order=games')));
  assert.equal(connects,countBefore+1);
  for(const g of [seven,all]){
   assert.equal(g.order,'games');
   assert.deepEqual(g.winners.map(w=>[w.game_id,w.paid_rounds]),[['69562',3],['A',3],['B',1],['C',1],['E',1]]);
   assert.equal(g.winners[1].last_paid_at,new Date(now-500000).toISOString());
  }
  assert.equal(seven.winners[1].amount_minor,54000);
  assert.equal(all.winners[1].amount_minor,108000);
  for(const query of ['?period=day&order=games','?period=week&order=recent','?period=week&order=games&order=biggest']){
   assert.equal((await handle(request(query))).status,404);
  }
  // Disjoint newest and biggest groups. Verify split wins, a later removed
  // part, and the full-query fallback when a boundary tie remains possible.
  const compareViews=async expectedQueries=>{
   let queries=0;
   const observed={connect:async()=>{
    const c=await pool.connect();
    return {query:(sql,params)=>{if(params)queries++;return c.query(sql,params);},release:()=>c.release()};
   }};
   const views=await readWinners(observed,{accountId:env.CSA_KEY_ID,period:'month',order:'both',now});
   assert.equal(queries,expectedQueries);
   for(const order of ['recent','biggest']){
    const reference=await readWinners(pool,{accountId:env.CSA_KEY_ID,period:'month',order,now});
    assert.deepEqual(views[order],reference);
   }
   return views;
  };
  for(let n=0;n<145;n++)await credit({game:'split',round:'batch-'+n,amount:200000-n*1000,
    when:new Date(now-200000+n*1000).toISOString()});
  await credit({game:'split',round:'batch-144',amount:150000,when:'2026-12-02T09:00:00Z'});
  const undo=await credit({game:'split',round:'batch-140',amount:300000,when:new Date(now-1).toISOString()});
  await credit({game:'split',round:'batch-140',movement:'debit',rollback:true,original:undo});
  const fast=await compareViews(1);
  assert.equal(fast.biggest.winners[0].amount_minor,206000);
  assert.equal(fast.recent.winners[0].amount_minor,206000);
  const opened=connects;
  const today=await Promise.all(['biggest','recent'].map(async order=>{
   const reply=await handle(request('?period=day&order='+order));
   assert.equal(reply.status,200);
   return reply.json();
  }));
  assert.equal(connects-opened,1);
  for(const [index,order] of ['biggest','recent'].entries()){
   const expected=await readWinners(pool,{accountId:env.CSA_KEY_ID,period:'day',order,now});
   assert.deepEqual(today[index],expected);
  }
  assert.equal(today[0].winners[0].amount_minor,200000);
  assert.equal(today[1].winners[0].amount_minor,100000);
  await pool.query("UPDATE sw_csa.transactions SET created_at=$1 WHERE game_id='split'",[new Date(now-1)]);
  await compareViews(2);
  // A new Ethiopian day, including both boundaries to the millisecond.
  const next=+periodStart('day',now)+2*86400000;
  const pay=(amount,round,offset=0,extra={})=>credit({amount,round,when:new Date(next+offset).toISOString(),...extra});
  await pay(9999999,'yesterday',-1);
  await pay(99999,'under');
  await pay(45000,'split-minimum');await pay(55000,'split-minimum',1);
  await pay(100000,'exact',2);
  await pay(9999999,'tomorrow',86400000);
  await pay(140000,'second',86399999);
  await pay(2000000,'first',10);
  await pay(110000,'cashback',20,{kind:'cashback'});
  const receipt=await pay(45000,'reversed-part',30);
  await pay(95000,'reversed-part',31);
  await pay(45000,'reversed-part',32,{rollback:true,movement:'debit',original:receipt});
  for(let i=0;i<70;i++)await pay(99999,'small-'+i,40+i);
  const dayOpts={accountId:env.CSA_KEY_ID,period:'day',now:next+86399999};
  const verified=await readWinners(pool,{...dayOpts,order:'both'});
  assert.deepEqual(verified.biggest.winners.map(r=>r.amount_minor),[2000000,140000,100000,100000]);
  assert.deepEqual(verified.recent.winners.map(r=>r.amount_minor),[140000,2000000,100000,100000]);
  for(const order of ['biggest','recent'])assert.deepEqual(verified[order],await readWinners(pool,{...dayOpts,order}));
 }finally{await pool.end();}
});
test('lifetime is authenticated, ranked only, masked, shared and asynchronously refreshed', async()=>{
 let count=0,t=now;
 const pool={connect:async()=>{count++;return {release(){},async query(sql){
  if(sql.startsWith('SELECT'))return {rows:[{public_id:'12345678',amount_minor:'12345',played_at:new Date(t),game_id:'1'}]};
 }}}};
 const handle=createWinnersReader({pool,env,now:()=>t});
 assert.equal((await handle(request('?period=all&order=recent'))).status,404);
 assert.equal((await handle(new Request('https://wallet.test/api/csa/winners?period=all'))).status,404);
 assert.equal(count,0);
 const current=()=>handle(request('?period=all',{ts:String(t/1000)}));
 await Promise.all(Array.from({length:50},current));
 await new Promise(setImmediate);
 const data=await (await current()).json();
 assert.equal(data.period,'all');assert.equal(data.winners[0].player,'12****678');assert.equal(count,1);
 t+=310000;assert.equal((await current()).status,200);assert.equal(count,2);
 await new Promise(setImmediate);t+=620000;assert.equal((await current()).status,503);
});

test('daily refresh shares both orders, retains verified data on errors and expires at Addis midnight',async()=>{
 let at=Date.parse('2026-12-19T20:59:50.000Z'),reads=0;
 const fake={connect:async()=>({release(){},async query(sql,params){
   if(!params)return;
   reads++;if(reads>1)throw Object.assign(Error('offline'),{code:'57014'});
   return {rows:['biggest','recent'].map(view_name=>({view_name,public_id:'78901234',game_id:'A',amount_minor:'100000',played_at:new Date(at),complete:true}))};
 }})};
 const board=monthlyReport({pool:fake,accountId:'qa',now:()=>at,period:'day'});
 await Promise.all(Array.from({length:100},()=>board.refresh()));
 assert.equal(reads,1);
 for(const order of ['biggest','recent'])assert.equal(board.read(order).winners[0].amount_minor,100000);
 at+=2000;await board.refresh();await board.refresh();assert.equal(reads,2);
 assert.equal(board.read('recent').period,'day');
 at+=8000;assert.equal(board.read('biggest'),null);
});

test('coalesced notifications wait for an older snapshot and refresh after a new commit',async()=>{
 const timers=[];
 let finish,reads=0,at=5000;
 const previous=new Promise(resolve=>{finish=resolve;});
 const reader={pending:()=>previous,refresh(){reads++}};
 const notify=dailyRefresh(reader,{schedule:(run,delay)=>{timers.push({run,delay});},now:()=>at});
 for(let n=0;n<50;n++)notify();
 assert.equal(timers.length,1);
 assert.equal(timers[0].delay,0);
 const first=timers.shift().run();
 assert.equal(reads,0);
 finish();await first;
 assert.equal(reads,1);
 at+=100;notify();notify();
 assert.equal(timers.length,1);
 assert.equal(timers[0].delay,1400);
 await timers.shift().run();
 assert.equal(reads,2);
});
