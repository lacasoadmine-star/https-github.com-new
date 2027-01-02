import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import pg from 'pg';
import {drawSchema} from './live-draw.mjs';
import {createControlCenter} from './control-center.mjs';
import {scoreTick,payScore,scorePlan} from "./live-score.mjs";
import {createWalletActivity} from "./wallet-activity.mjs";


test('Owner ranked live score in isolated PostgreSQL',async t=>{
 const url=new URL('postgres://postgres:csa-local-test-only@127.0.0.1:55432/csa_qa');
 const admin=new pg.Pool({connectionString:url.href});
 const db='daily_'+randomUUID().replaceAll('-','');
 await admin.query('CREATE DATABASE '+db);url.pathname='/'+db;
 const pool=new pg.Pool({connectionString:url.href});
 t.after(async()=>{await pool.end();await admin.query('DROP DATABASE '+db);await admin.end()});
 const start=Date.parse('2027-01-05T00:00:00+03:00'), DAY=86400000;
 let at=start-DAY;
 const api=createControlCenter({pool,env:{CSA_KEY_ID:'acct'},now:()=>at,onError:x=>console.error(x)});

 async function call(data,token='a',query='',origin='https://agentsystem.superwinn.net'){
  const r=await api(new Request('https://agentsystem.superwinn.net/api/control-center?section=live-score'+query,{method:data?'POST':'GET',headers:{origin,cookie:'sw_session='+token.repeat(64),'content-type':'application/json'},body:data&&JSON.stringify(data)}));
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
 await q(drawSchema);await q(drawSchema);
 await q(`ALTER TABLE sw_csa.transactions ADD COLUMN play_session_id text, ADD COLUMN balance_before bigint, ADD COLUMN balance_after bigint,
 ADD PRIMARY KEY (account_id,transaction_id);
 CREATE UNIQUE INDEX csa_one_successful_reversal ON sw_csa.transactions(account_id,original_transaction_id)
  WHERE original_transaction_id IS NOT NULL AND result_status='OK';
 CREATE INDEX win_round_cancel ON sw_csa.transactions(account_id,player_id,round_id)
  WHERE rollback AND result_status='OK' AND original_transaction_id IS NULL;
 CREATE UNIQUE INDEX player_key ON sw_csa.players(account_id,player_id,currency);
 CREATE TABLE sw_csa.play_sessions(id text PRIMARY KEY,account_id text,player_id text,user_id text,game_id text,currency text);
 INSERT INTO sw_csa.play_sessions SELECT id||game,'acct',id,id,game,'ETB' FROM sw_rebuild.users CROSS JOIN unnest(ARRAY['slot','crash']) game WHERE role='player';
 INSERT INTO sw_rebuild.sessions VALUES(repeat('d',64),'beta',9999999999999)`);
 const player=createWalletActivity({pool,account:'acct',now:()=>at});
 async function read(token='c',extra=''){
  const r=await player(new Request('https://superwinn.net/api/csa/activity?scope=live-score'+extra,{headers:{cookie:'sw_session='+token.repeat(64)}}));
  return {status:r.status,...await r.json()};
 }
 async function post(user,round,stake,amount,time,game='slot',original=null,bad=false){
  const tx=randomUUID(),from=stake?user:'house',to=stake?'house':user;
  await q("INSERT INTO sw_rebuild.transfers VALUES($1,$2,$3,$4,$5,'house',NULL)",[tx,from,to,amount,stake?'bet':'win']);
  if(!bad)await q('INSERT INTO sw_rebuild.ledger VALUES($1,$2,-$4::bigint),($1,$3,$4)',[tx,from,to,amount]);
  await q(`INSERT INTO sw_csa.transactions VALUES('acct',$1,$1,$9,$2,$3,$4,$5,$6,$7,'ETB','OK',$3,$8,$10,10000,$11)`,
   [user,round,tx,original,!!original,stake?'debit':'credit',amount,new Date(start+time),game,user+game,10000+(stake?-amount:amount)]);
  return tx;
 }
 const body={action:'preview',start,currency:'ETB',period:'hour',cycles:2,total:'100000',places:3,bands:[[1,'30000'],[3,'7500']],bonuses:[[2,'5000']]};
 const key=randomUUID(),preview=await call(body),fund={...body,action:'start',key,confirmed:true,fingerprint:preview.fingerprint};
 await t.test('exact bonus budget and locked review, preview is free, owner only',async()=>{
  assert.equal(preview.status,200);
  assert.deepEqual(preview.tiers,[[1,30000,0],[2,7500,5000],[3,7500,0]]);
  assert.equal((await call({...body,total:'99999'})).error,'PRIZE_TOTAL_MISMATCH');
  assert.equal((await call({...body,bonuses:[[2,'1'],[2,'2']]})).error,'INVALID_BONUS');
  assert.equal((await call({...body,bonuses:[[3,'50000']]})).error,'BONUS_OVER_BUDGET');
  assert.equal((await call({...fund,bonuses:[[1,'5000']]})).error,'REVIEW_REQUIRED');
  assert.equal((await call(fund,'b')).status,403);assert.equal((await call(fund,'c')).status,403);
  assert.equal((await read('a')).status,401);
  assert.equal((await read('c','&user_id=beta')).status,400);
  assert.equal((await read()).board,null);assert.equal(await balance('owner'),1000000);
  const scaled=scorePlan({...body,places:10000,total:'34567891',bands:[]});
  for(const [i,rows] of [scaled.tiers,scaled.higher].entries()){
   let prev=0,sum=0;for(const [last,base,bonus] of rows){sum+=(last-prev)*(base+bonus);prev=last}
   assert.equal(prev,10000);assert.equal(sum,scaled.pool+i);
  }
 });
 await t.test('concurrent starts share one reserve, scheduled draw stays empty',async()=>{
  const res=await Promise.all([call(fund),call(fund)]);
  assert.deepEqual(res.map(x=>x.replayed).sort(),[false,true]);
  assert.equal(await balance('owner'),900000);
  assert.equal((await call({...fund,key:randomUUID()})).error,'DRAW_ALREADY_OPEN');
  assert.equal((await read()).board.status,'Scheduled');
  assert.equal(await run(scoreTick),false);
 });
 await t.test('multi-game scores, split returns, free rounds, incomplete receipts and reversals',async()=>{
  await post('alpha','old',true,1,-500);await post('alpha','old',false,5000,50);
  await post('alpha','one',true,50,10);await post('alpha','one',false,100,30);
  await post('alpha','one',false,50,40);await post('alpha','one',true,10,80,'crash');await post('alpha','one',false,20,90,'crash');
  await post('alpha','free',false,8000,99);
  await post('beta','one',true,20,10);await post('beta','one',false,40,100);
  await post('beta','one',false,2000,101,'slot',null,true);
  const credit=await post('beta','one',false,4000,103);
  at=start+5000;await Promise.all([run(scoreTick),run(scoreTick)]);
  assert.equal((await read('d')).board.mine.position,1);
  await post('beta','one',true,4000,20600,'slot',credit);
  at=start+23000;await run(scoreTick);
  const state=await read(),owner=(await call()).board;
  assert.equal(state.board.mine.position,1);assert.deepEqual(state.board.tiers,preview.tiers);
  assert.deepEqual(owner.rows.map(r=>[r.player,Number(r.score),r.amount,r.paid]),[['358****',5,'30000',false],['426****',2,'12500',false]]);
  assert.deepEqual(state.board.rows.map(r=>r.amount),owner.rows.map(r=>r.amount));
  assert.doesNotMatch(JSON.stringify(state),/alpha|beta|private-name|358888|user_id|owner_id/);
  assert.equal(await run(payScore),false);assert.equal(await balance('alpha'),0);
 });
 await t.test('final scoring includes only the prior round’s late return, exact payout once with holds and refunds',async()=>{
  const hour=3600000;
  await post('alpha','one',false,50,hour+20000);
  await post('beta','next',true,10,hour+5);await post('beta','next',false,400,hour+10);
  at=start+hour+20001;await run(scoreTick);await run(scoreTick);
  assert.equal((await read()).board.period,2);
  const past='&at='+start;
  assert.equal((await read('c',past)).board.status,'Verifying');assert.equal(await run(payScore),false);
  at=start+hour+60000;await run(scoreTick);await run(scoreTick);
  assert.equal((await read('c',past)).board.status,'Final');
  assert.equal(Number((await read('c',past)).board.mine.score),6);
  await q("INSERT INTO sw_rebuild.account_limits VALUES('beta',1)");
  await Promise.all(Array.from({length:6},()=>run(payScore)));
  assert.equal(await balance('owner'),907500);assert.equal(await balance('beta'),0);assert.equal(await balance('alpha'),30000);
  assert.equal((await read('d',past)).board.mine.held,true);
  assert.equal((await read()).notice.amount,'30000');
  assert.equal((await read('d')).notice,null);
  await q("DELETE FROM sw_rebuild.account_limits WHERE user_id='beta'");at+=60001;
  await Promise.all([run(payScore),run(payScore)]);assert.equal(await balance('beta'),12500);
  assert.equal((await read('d',past)).board.mine.paid,true);
  at=start+2*hour+61000;await run(scoreTick);await run(scoreTick);
  await Promise.all([run(payScore),run(payScore),run(payScore)]);
  assert.equal(await balance('beta'),42500);assert.equal(await balance('owner'),927500);
  assert.equal(await balance('live-score:'+key),0);
  assert.equal((await call()).open,null);
  assert.equal((await q("SELECT count(*)::int n FROM sw_rebuild.transfers WHERE kind='tournament_prize'")).rows[0].n,3);
  assert.equal((await q("SELECT transfer_id FROM sw_rebuild.ledger GROUP BY transfer_id HAVING sum(delta)<>0 OR count(*)<>2")).rowCount,0);
 });
 await t.test('Start now, cancel upcoming only, identified request never charges twice',async()=>{
  const b={...body,start:'now',period:'day'},v=await call(b),id=randomUUID();
  const reserve={...b,action:'start',key:id,fingerprint:v.fingerprint,confirmed:true};
  assert.equal((await call(reserve)).ok,true);assert.equal((await read()).board.status,'Live');
  const cancel={action:'cancel',key:id,confirmed:true};
  assert.equal((await call(cancel)).ok,true);assert.equal((await call(cancel)).ok,true);
  assert.equal((await read()).board.status,'Live');
  await run(payScore);assert.equal(await balance('live-score:'+id),50000);
  at+=DAY+60001;await run(scoreTick);await run(payScore);
  assert.equal((await call(reserve)).replayed,true);
  assert.equal(await balance('live-score:'+id),0);assert.equal(await balance('owner'),927500);
 });
 await t.test('1,100 players, last page, exact tiers, zero scores, no duplicate score on overlap',async()=>{
  const b={...body,places:1100,cycles:1,start:'now',bands:[],bonuses:[[14,'99']]},v=await call(b);
  const id=randomUUID();
  assert.equal((await call({...b,action:'start',confirmed:true,key:id,fingerprint:v.fingerprint})).ok,true);
  await q(`INSERT INTO sw_rebuild.users SELECT 'p'||i,'user'||i,'player','active',500000+i FROM generate_series(1,1100)i;
   INSERT INTO sw_csa.players SELECT 'acct',id,id,true,'ETB' FROM sw_rebuild.users WHERE id LIKE 'p%';
   INSERT INTO sw_csa.play_sessions SELECT id||'slot','acct',id,id,'slot','ETB' FROM sw_rebuild.users WHERE id LIKE 'p%';
   INSERT INTO sw_rebuild.transfers SELECT id||'stake',id,'house',10,'bet',id,NULL FROM sw_rebuild.users WHERE id LIKE 'p%';
   INSERT INTO sw_rebuild.transfers SELECT id||'paid','house',id,100,'win',id,NULL FROM sw_rebuild.users WHERE id LIKE 'p%' AND id<>'p1100';
   INSERT INTO sw_rebuild.ledger SELECT id,sender,-amount FROM sw_rebuild.transfers WHERE id LIKE 'p%';
   INSERT INTO sw_rebuild.ledger SELECT id,recipient,amount FROM sw_rebuild.transfers WHERE id LIKE 'p%';`);
  await q(`INSERT INTO sw_csa.transactions SELECT 'acct',actor,actor,'slot','r',id,NULL,false,CASE WHEN kind='bet' THEN 'debit' ELSE 'credit' END,
   amount,'ETB','OK',id,$1,actor||'slot',500,CASE WHEN kind='bet' THEN 490 ELSE 600 END
   FROM sw_rebuild.transfers WHERE id LIKE 'p%'`,[new Date(at+100)]);
  await q('ANALYZE sw_csa.transactions;ANALYZE sw_rebuild.transfers;ANALYZE sw_rebuild.ledger;ANALYZE sw_rebuild.users;ANALYZE sw_csa.players;ANALYZE sw_csa.play_sessions');
  at+=4000;await run(scoreTick);at+=4500;await run(scoreTick);
  const page=(await read('c','&after=1000')).board;
  assert.equal(page.count,1100);assert.equal(page.more,false);assert.equal(page.rows[99].amount,undefined);
  const a=(await read()).board;
  assert.equal(a.rows[13].bonus,'99');assert.equal(Number(a.rows[0].score),10);
  assert.equal(a.rows[13].amount,(await call()).board.rows[13].amount);
  at+=3600000+60000;await run(scoreTick);
  const due=(await q('SELECT count(*)::int n,sum(amount) amount FROM sw_csa.live_score_due WHERE event=$1',[id])).rows[0];
  assert.deepEqual(due,{n:1100,amount:'100000'});
 });
});
