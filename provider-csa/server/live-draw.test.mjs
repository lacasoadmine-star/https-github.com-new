import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import pg from 'pg';
import {readScore} from "./live-score.mjs";
import {drawHealth,drawSchema,drawPlan,drawTick,payDraw,prizeTable} from './live-draw.mjs';
import {createControlCenter} from './control-center.mjs';


test('Owner live draw in isolated PostgreSQL',async t=>{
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
  const r=await api(new Request('https://agentsystem.superwinn.net/api/control-center?section=live-draw'+query,{method:data?'POST':'GET',headers:{origin,cookie:'sw_session='+token.repeat(64),'content-type':'application/json'},body:data&&JSON.stringify(data)}));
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
 async function leg(user,round,stake,amount,time=100,original=null){
  const id=randomUUID();
  await q('INSERT INTO sw_rebuild.transfers VALUES($1,$2,$3,$4,$5,$6,NULL)',[id,stake?user:'house',stake?'house':user,amount,stake?'bet':'win',user]);
  await q(`INSERT INTO sw_csa.transactions VALUES('acct',$1,$1,'g',$2,$3,$4,$5,$6,$7,'ETB','OK',$3,$8)`,
   [user,round,id,original,!!original,stake?'debit':'credit',amount,new Date(start+time)]);
  return id;
 }
 await q(drawSchema);await q(drawSchema);
 const body={action:'start',confirmed:true,currency:'ETB',key:randomUUID(),start:'now',period:'hour',cycles:2,total:'900001',places:1000};
 at=start;
 await t.test('auto allocation preserves all seats, order and every cent',async()=>{
  for(const n of [1,10,499,500,501,1000,1500,10000]){
   const min=Math.min(n,500)*800000+Math.max(0,n-500)*20000;
   const max=Math.min(n,500)*3000000+Math.max(0,n-500)*800000;
   for(const pool of [n,min-1,min,min+1,Math.floor((min+max)/2),max,max+1]){
    const a=prizeTable(pool,n);
    assert.equal(a.length,n);assert.equal(a.reduce((x,y)=>x+y),pool);
    assert(a.every((x,i)=>Number.isSafeInteger(x)&&x>0&&(!i||a[i-1]>=x)));
    if(pool>=min&&pool<=max)assert(a.every((x,i)=>i<500?x>=800000&&x<=3000000:x>=20000&&x<=800000));
   }
  }
  const p=drawPlan(body);assert.equal(p.pool,450000);assert.equal(p.extra,1);assert.equal(p.count,1000);
 });
 await t.test('no money on preview or invalid requests, owner and origin only',async()=>{
  assert.equal((await call()).draw,null);
  assert.equal((await call(body,'b')).status,403);assert.equal((await call(body,'c')).status,403);
  assert.equal((await call(body,'a','','https://invalid.test')).status,403);
  for(const patch of [{confirmed:false},{places:0},{places:10001},{cycles:0},{period:'minute'},{currency:'USD'},{start:start-500},{total:'1'},{recipient:'alpha'}]){
   assert.equal((await call({...body,...patch})).status,400);
  }
  const preview=await call({...body,action:'preview',total:'10350000',cycles:1});
  assert.equal(preview.scaled,true);assert.equal(preview.count,1000);
  assert.equal((await call({...body,total:'1000001'})).error,'INSUFFICIENT_FUNDS');
  assert.equal(await balance('owner'),1000000);assert.equal((await call()).draw,null);
  assert.equal(await run(drawTick),false);assert.equal(await run(payDraw),false);
 });
 await t.test('duplicate starts and parallel delivery cannot double debit or double award',async()=>{
  const results=await Promise.all([call(body),call(body),call(body)]);
  assert.deepEqual(results.map(x=>x.replayed).sort(),[false,true,true]);
  assert.equal((await call({...body,places:500})).error,'REQUEST_CONFLICT');
  assert.equal((await call({...body,key:randomUUID()})).error,'DRAW_ALREADY_OPEN');
  assert.equal(await balance('owner'),99999);
  await leg('alpha','before',true,50,-100);
  await leg('beta','before',true,50,-500);
  await leg('alpha','a',true,5,50);await leg('alpha','b',true,50,100);
  const tx=await leg('beta','x',true,5,90);await leg('beta','x',false,5,100,tx);
  at=start+7000;await run(drawTick);assert.equal(await run(payDraw),false);
  at=start+20000;await Promise.all([run(drawTick),run(drawTick)]);
  const state=await call();assert.equal(state.draw.stats.winners,1);
  assert.equal(state.draw.rows[0].player,'358****');assert.doesNotMatch(JSON.stringify(state),/alpha|beta|private-name|358888/);
  await Promise.all([run(payDraw),run(payDraw),run(payDraw)]);
  assert.equal(await balance('alpha'),drawPlan(body).second[0]);
  assert.equal((await call()).draw.stats.paid,1);
  assert.deepEqual(await drawHealth(pool,'acct'),{pending:0,held:0,paid:1,mismatches:0});
  const screen=await readScore(pool,'acct','alpha',null,at);
  assert.equal(screen.draw.mine.amount,String(drawPlan(body).second[0]));
  assert.equal(screen.draw.rows[0].player,'358****');
  assert.equal(screen.draw.rows[0].paid,String(at));
  assert.doesNotMatch(JSON.stringify(screen),/alpha|beta|private-name|358888/);
  at+=64000;await run(drawTick);assert.equal(await run(payDraw),false);
 });
 await t.test('new players, held credit, next hour reset and refund only unassigned seats',async()=>{
  await leg('beta','b',true,20,82000);at=start+100000;
  await run(drawTick);
  await q("INSERT INTO sw_rebuild.account_limits VALUES('beta',1)");
  await run(payDraw);assert.equal((await call()).draw.stats.held,1);assert.equal(await balance('beta'),0);
  await q("DELETE FROM sw_rebuild.account_limits");at+=61000;await run(payDraw);
  assert.equal(await balance('beta'),drawPlan(body).second[1]);
  at=start+3600000+9000;await run(drawTick);
  await leg('alpha','c',true,50,3600050);await run(drawTick);await run(payDraw);
  assert.equal((await call()).draw.selected,2);assert.equal((await call()).draw.stats.paid,1);
  assert.equal((await call(undefined,'a','&from=1')).draw.stats.paid,2);
  at=start+7200000+8000;await run(drawTick);await run(payDraw);
  assert.equal(await run(payDraw),false);
  assert.equal(await balance('live-draw:'+body.key),0);
  assert.equal(await balance('owner')+await balance('alpha')+await balance('beta'),1000000);
  assert.equal((await call()).draw.refund.paid,String(at));
 });
 await t.test('future daily run cannot start early and stopping twice returns unused pool once',async()=>{
  const next={...body,key:randomUUID(),period:'day',start:at+100000,total:'89000',places:1001};
  const before=await balance('owner');assert.equal((await call(next)).ok,true);
  assert.equal(await run(drawTick),false);
  const stop={action:'stop',confirmed:true,id:next.key};
  assert.equal((await call({...stop,confirmed:false})).status,400);
  await Promise.all([call(stop),call(stop)]);
  await run(payDraw);assert.equal(await run(payDraw),false);assert.equal(await balance('owner'),before);
  assert.equal((await q('SELECT transfer_id FROM sw_rebuild.ledger GROUP BY transfer_id HAVING sum(delta)<>0 OR count(*)<>2')).rowCount,0);
 });
});
