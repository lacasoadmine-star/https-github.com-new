import test from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import {raceControl,raceSchema,settleOne,runAwards} from './daily-awards.mjs';
import {randomUUID} from 'node:crypto';
import {dailyRace,dayMs,standings,prizePool} from './daily-race.mjs';

const start=Date.parse('2026-12-31T00:00:00+03:00');
test('one planned prize per distinct player and exact cap, including short days',()=>{
 const rows=Array.from({length:1002},(_,i)=>({user_id:'u'+i,public_id:String(1000000+i),score:1003-i,first_win:start+i,deposit_minor:100000}));
 const {summary,byUser}=standings(rows,start,start+dayMs-1);
 assert.equal(summary.board.length,1000);
 assert.equal(summary.planned,300000);assert.equal(summary.remaining,0);
 assert.equal(byUser.get('u1000').prize,0);
 assert.ok(byUser.get('u999').prize>0);
 const short=standings(rows.slice(0,2),start,start+dayMs-1).summary;
 assert.equal(short.remaining,prizePool-short.board[0].prize-short.board[1].prize);
 assert.throws(()=>standings([rows[0],rows[0]],start,start+1));
 assert.equal(summary.board[0].player,'10****000');
});
test('merge simultaneous reads, reject stale midnight results and refresh next day',async()=>{
 let at=start+dayMs-1,calls=0,resolve;
 const api=dailyRace({pool:{query(){calls++;return new Promise(done=>{resolve=done})}},now:()=>at});
 const pending=[api.snapshot(),api.snapshot()];assert.equal(calls,1);
 at++;resolve({rows:[]});
 for(const p of pending)await assert.rejects(p,/DAY_CHANGED/);
 const next=api.snapshot();resolve({rows:[]});assert.equal((await next).summary.starts,at);
 await api.snapshot();assert.equal(calls,2);
});
test('Games Reserve and read-only standings on isolated PostgreSQL with settled split wins, equal bets, rollbacks and pending records',async()=>{
 const db='race_'+randomUUID().replaceAll('-','');
 const url=new URL('postgres://postgres:csa-local-test-only@127.0.0.1:55432/csa_qa');
 const admin=new pg.Client({connectionString:url.href});await admin.connect();
 await admin.query('create database '+db);url.pathname='/'+db;
 const dbClient=new pg.Client({connectionString:url.href});await dbClient.connect();
 try{
 const token='a'.repeat(64);
 await dbClient.query(`
 CREATE SCHEMA sw_rebuild;CREATE SCHEMA sw_csa;CREATE SCHEMA sw_support;
 CREATE TABLE sw_rebuild.users(id text primary key,public_id bigint,status text,role text);
 CREATE TABLE sw_rebuild.sessions(user_id text,token text,expires bigint);
 CREATE TABLE sw_rebuild.transfers(id text primary key,sender text,recipient text,amount bigint,kind text,actor text,created_at timestamptz);
 CREATE TABLE sw_rebuild.withdrawals(id text,user_id text,status text);
 CREATE TABLE sw_csa.transactions(account_id text,transaction_id text,user_id text,player_id text,game_id text,round_id text,currency text,
 movement_type text,result_status text,rollback boolean,original_transaction_id text,amount_minor bigint,transfer_id text,created_at timestamptz);
 CREATE TABLE sw_support.verified_rounds(account_id text,user_id text,player_id text,game_id text,round_id text,confirmed boolean,voided boolean,
 bet_minor bigint,win_minor bigint,ended_at timestamptz,PRIMARY KEY(account_id,player_id,game_id,round_id));
 INSERT INTO sw_rebuild.users VALUES ('private-user',1200011,'active','player'),('other',1200012,'active','player'),('blocked',1200013,'blocked','player');
 INSERT INTO sw_rebuild.sessions VALUES ('private-user','${token}',${start+dayMs*2});
 `);
 async function round(name,{account='brand',who='private-user',game='a',win=150,approved=true,voided=false,when=start,missing=false}={}){
  const time=new Date(when);
  for(const [suffix,kind,amount] of [['x','debit',100],['y','credit',win-20],['z','credit',20]]){
   const id=game+name+suffix;
   if(!missing||suffix!=='z')await dbClient.query('INSERT INTO sw_rebuild.transfers VALUES($1,$2,$3,$4,$5)',[id,kind==='debit'?who:'house',kind==='credit'?who:'house',amount,kind==='credit'?'win':'bet']);
   await dbClient.query("INSERT INTO sw_csa.transactions VALUES($1,$2,$3,$3,$4,$5,'ETB',$6,'OK',false,NULL,$7,$2,$8)",[account,id,who,game,name,kind,amount,time]);
  }
  if(approved!==null)await dbClient.query('INSERT INTO sw_support.verified_rounds VALUES($1,$2,$2,$3,$4,$5,$6,100,$7,$8)',[account,who,game,name,approved,voided,win,time]);
 }
 await round('first');await round('first',{game:'b'});await round('zero',{win:100});await round('loss',{win:30});
 await round('void',{voided:true});await round('pending',{approved:null});await round('denied',{approved:false});
 await round('missing',{missing:true});await round('outside',{account:'another'});await round('disabled',{who:'blocked'});
 await round('next',{when:start+dayMs});await round('prev',{when:start-1});await round('other',{who:'other'});
 await round('reversal');await round('legacy');
 await dbClient.query(`INSERT INTO sw_csa.transactions
 SELECT account_id,transaction_id||'r',user_id,player_id,game_id,round_id,currency,'debit','OK',true,
 CASE WHEN round_id='legacy' THEN NULL ELSE transaction_id END,amount_minor,NULL,created_at
 FROM sw_csa.transactions WHERE transaction_id IN ('areversaly','alegacyz');`);
 await dbClient.query('BEGIN READ ONLY');
 let at=start+dayMs-1;
 const api=dailyRace({account:'brand',pool:dbClient,now:()=>at});
 const req=(path='',method='GET',key=token)=>new Request('https://example.test/api/csa/daily-race'+path,{method,headers:{cookie:'sw_session='+key}});
 assert.equal(await api.handle(req('-other')),null);
 assert.equal((await api.handle(req('','POST'))).status,405);
 assert.equal((await api.handle(req('?user=other'))).status,400);
 assert.equal((await api.handle(req('','GET','b'.repeat(64)))).status,401);
 const res=await api.handle(req());
 assert.equal(res.status,200);assert.match(res.headers.get('cache-control'),/no-store/);
 const body=await res.json();
 assert.equal(body.me.score,2);assert.equal(body.me.pending,1);assert.equal(body.me.rank,1);
 assert.equal(body.board.length,2);assert.equal(body.paid,false);
 assert(!JSON.stringify(body).includes('private-user'));assert(!JSON.stringify(body).includes('1200011'));
 at++;const next=await (await api.handle(req())).json();assert.equal(next.me.score,1);assert.equal(next.starts,at);
 await dbClient.query('ROLLBACK');
 const pool=new pg.Pool({connectionString:url.href,max:5});
 try{
  await dbClient.query(`
    ALTER TABLE sw_rebuild.users ADD COLUMN username text;
    ALTER TABLE sw_rebuild.transfers ADD COLUMN notes text;
    CREATE TABLE sw_rebuild.wallets(id text primary key,balance bigint CHECK(balance>=0));
    CREATE TABLE sw_rebuild.ledger(transfer_id text,wallet_id text,delta bigint,PRIMARY KEY(transfer_id,wallet_id));
    CREATE TABLE sw_rebuild.notifications(id text PRIMARY KEY,user_id text,message text);
    CREATE TABLE sw_rebuild.account_limits(user_id text,max_balance bigint);
    CREATE TABLE sw_rebuild.audit(id bigserial,actor text,event text,target text,details jsonb);
    CREATE TABLE sw_csa.players(account_id text,player_id text,user_id text,enabled boolean,currency text);
    INSERT INTO sw_csa.players SELECT 'brand',id,id,true,'ETB' FROM sw_rebuild.users;
    INSERT INTO sw_rebuild.users VALUES('boss',100002,'active','owner','lacaso');
    INSERT INTO sw_rebuild.wallets VALUES('boss',50000000),('private-user',1000),('other',2000),('house',90000000);
  `);
  await dbClient.query(raceSchema);
  const owner={id:'boss',username:'lacaso',public_id:100002,role:'owner',status:'active'};
  const order={confirm:true,source:'games_reserve',floorETB:500000,dailyETB:300000,maxPlayers:1000,revision:0,action:'start'};
  const ctl=(b,actor=owner)=>raceControl(dbClient,actor,'brand',b,start-1);
  await assert.rejects(ctl(order,{...owner,role:'agent'}),/OWNER_ONLY/);
  await assert.rejects(ctl({...order,dailyETB:500000}),/CHECK_POLICY/);
  await assert.rejects(ctl({...order,source:'owner'}),/CHECK_POLICY/);
  await assert.rejects(ctl({...order,floorETB:900000}),/RESERVE_TOO_LOW/);
  const policy=await ctl(order);assert.equal(policy.starts,start);
  await assert.rejects(ctl(order),/CHECK_POLICY/);
  at=start+dayMs-1;
  const report=await dailyRace({account:'brand',pool,now:()=>at,withReceipts:true}).snapshot();
  const work={rows:report.candidates,starts:start};
  const once=()=>settleOne(pool,'brand',work,()=>at);
  const money=async()=>Object.fromEntries((await dbClient.query('SELECT id,balance::int FROM sw_rebuild.wallets')).rows.map(r=>[r.id,r.balance]));
  await dbClient.query("UPDATE sw_rebuild.wallets SET balance=50000000 WHERE id='house'");
  assert.equal(await once(),'low');
  await dbClient.query("UPDATE sw_rebuild.wallets SET balance=90000000 WHERE id='house'");
  const before=await money();
  await dbClient.query('ALTER TABLE sw_rebuild.notifications ADD CHECK(false)');
  await assert.rejects(once(),/check constraint/);
  assert.deepEqual(await money(),before);
  await dbClient.query('ALTER TABLE sw_rebuild.notifications DROP CONSTRAINT notifications_check');
  await dbClient.query("UPDATE sw_support.verified_rounds SET voided=true WHERE user_id='other'");
  await runAwards(pool,'brand',report,()=>at);
  assert.equal((await money()).other,2000);
  await dbClient.query("UPDATE sw_support.verified_rounds SET voided=false WHERE user_id='other'");
  await Promise.all(Array.from({length:8},once));
  await runAwards(pool,'brand',report,()=>at);
  const after=await money();
  const receipts=(await dbClient.query('SELECT * FROM sw_csa.daily_race_reserve_paid_v1')).rows;
  assert.equal(receipts.length,2);assert.equal(new Set(receipts.map(r=>r.recipient)).size,2);
  const spent=receipts.reduce((s,r)=>s+Number(r.amount),0);
  assert.equal(spent,2000000);
  const details=await (await dailyRace({account:'brand',pool,now:()=>at,withReceipts:true}).handle(req())).json();
  assert.equal(details.me.officialMinor,'150');
  assert.equal(details.me.score,2);
  assert.equal(details.me.prize,15000);
  assert(details.board.every(r=>!('officialMinor' in r)));
  assert.equal(after.boss,before.boss);assert.equal(after.house,before.house-spent);
  assert.equal(after['private-user']+after.other,3000+spent);
  assert.equal((await dbClient.query('SELECT sum(delta)::int net FROM sw_rebuild.ledger')).rows[0].net,0);
  assert.equal((await dbClient.query("SELECT count(*)::int n FROM sw_rebuild.transfers WHERE kind='win_time_bonus'")).rows[0].n,2);
  assert.equal((await dailyRace({account:'brand',pool,now:()=>at,withReceipts:true}).snapshot()).summary.planned,spent/100);
  await ctl({revision:1,action:'pause',confirm:true});
  assert.equal(await once(),'inactive');assert.deepEqual(await money(),after);
  // A second isolated account, two full days with the same 2,000 eligible
  // players, no deposits and high enough test reserve for both daily pools.
  await dbClient.query(`UPDATE sw_rebuild.wallets SET balance=130000000 WHERE id='house';
   INSERT INTO sw_rebuild.users SELECT 'q'||n,2000000+n,'active','player',null FROM generate_series(1,2000)n;
   INSERT INTO sw_rebuild.wallets SELECT id,10000 FROM sw_rebuild.users WHERE id LIKE 'q%';
   INSERT INTO sw_csa.players SELECT 'full',id,id,true,'ETB' FROM sw_rebuild.users WHERE id LIKE 'q%';
   INSERT INTO sw_support.verified_rounds
    SELECT 'full',id,id,'official','spin-'||d,true,false,1000,3500,
      timestamptz '2026-12-31 00:01:00+03'+interval '1 day'*d
    FROM sw_rebuild.users CROSS JOIN generate_series(0,1)d WHERE id LIKE 'q%';
   INSERT INTO sw_csa.transactions SELECT 'full',user_id||round_id||k,user_id,player_id,game_id,round_id,'ETB',k,
    'OK',false,NULL,CASE WHEN k='debit' THEN bet_minor ELSE win_minor END,user_id||round_id||k,ended_at
    FROM sw_support.verified_rounds CROSS JOIN (VALUES('debit'),('credit')) m(k) WHERE account_id='full';
   INSERT INTO sw_rebuild.transfers(id,sender,recipient,amount,kind)
    SELECT transaction_id,CASE WHEN movement_type='debit' THEN user_id ELSE 'house' END,
    CASE WHEN movement_type='credit' THEN user_id ELSE 'house' END,amount_minor,
    CASE WHEN movement_type='credit' THEN 'win' ELSE 'bet' END FROM sw_csa.transactions WHERE account_id='full';
   CREATE INDEX fixture_round ON sw_csa.transactions(account_id,player_id,game_id,round_id);
   CREATE INDEX fixture_cancel ON sw_csa.transactions(account_id,user_id) WHERE rollback;
   CREATE INDEX fixture_map ON sw_csa.players(account_id,user_id);
   ANALYZE sw_csa.transactions; ANALYZE sw_support.verified_rounds; ANALYZE sw_rebuild.transfers;`);
  await dbClient.query("INSERT INTO sw_csa.daily_race_reserve_v1 VALUES('full','boss',true,50000000,$1,1)",[start]);
  const beforeCount=(await dbClient.query("SELECT count(*) FROM sw_csa.transactions")).rows[0].count;
  const paidDays=[];
  for(let d=0;d<2;d++){
   at=start+d*dayMs+dayMs-1000;
   const full=dailyRace({account:'full',pool,now:()=>at,withReceipts:true});
   const snapshot=await full.snapshot();
   assert.equal(snapshot.summary.winners,2000);
   let paid=0;
   for(let round=0;round<84;round++)paid+=await runAwards(pool,'full',snapshot,()=>at);
   assert.equal(paid,1000);
   assert.equal(await runAwards(pool,'full',snapshot,()=>at),0);
   full.invalidate();
   const actual=await full.snapshot();
   assert.equal(actual.summary.planned,300000);
   assert.equal(actual.summary.remaining,0);
   assert.equal(actual.summary.recipients,1000);
   const paidGroup=new Set([...actual.byUser].filter(([,v])=>v.prize).map(([id])=>id));
   assert.equal(paidGroup.size,1000);paidDays.push(paidGroup);
   assert.equal((await money()).house,130000000-(d+1)*30000000);
  }
  assert.equal(new Set([...paidDays[0],...paidDays[1]]).size,2000);
  assert.equal((await money()).boss,before.boss);
  assert.equal((await dbClient.query('SELECT sum(delta)::int net FROM sw_rebuild.ledger')).rows[0].net,0);
  assert.equal((await dbClient.query('SELECT count(*) FROM sw_csa.transactions')).rows[0].count,beforeCount);
 }finally{await pool.end();}
 }finally{
  await dbClient.end();await admin.query('drop database '+db);await admin.end();
 }
});
