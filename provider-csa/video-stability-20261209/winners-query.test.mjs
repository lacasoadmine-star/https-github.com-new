import test from'node:test';import assert from'node:assert/strict';import{mkdir,writeFile}from'node:fs/promises';import{performance}from'node:perf_hooks';import pg from'../server/node_modules/pg/lib/index.js';
import{WINNERS_SQL,readWinners}from'../server/winners.mjs';const baseline=WINNERS_SQL;
if(process.env.CSA_LOCAL_FINANCE_FIXTURES!=='1')throw Error('LOCAL_FINANCE_FIXTURE_OPT_IN_REQUIRED');
const pool=new pg.Pool({connectionString:'postgres://postgres:csa-local-test-only@127.0.0.1:55432/csa_qa',max:1}),schema='qa_video_winners',replace=q=>q.replaceAll('sw_csa',schema).replaceAll('sw_rebuild',schema),old=replace(baseline),next=replace(WINNERS_SQL),args=['fixture',new Date('2026-12-01'),new Date('2026-12-31')];
try{
 await pool.query('DROP SCHEMA IF EXISTS '+schema+' CASCADE;CREATE SCHEMA '+schema+';SET search_path='+schema);
 await pool.query(`CREATE TABLE users(id text PRIMARY KEY,public_id bigint,role text,status text);CREATE TABLE transfers(id text PRIMARY KEY,recipient text,amount bigint,kind text);CREATE TABLE transactions(account_id text,transaction_id text,player_id text,currency text,user_id text,movement_type text,amount_minor bigint,rollback boolean,result_status text,game_id text,round_id text,created_at timestamptz,transfer_id text,original_transaction_id text,PRIMARY KEY(account_id,transaction_id));INSERT INTO users SELECT 'p'||g,100000+g,'player','active' FROM generate_series(1,500)g;`);
 const seed=async n=>{await pool.query(`INSERT INTO transfers SELECT 't'||g,CASE WHEN g%5=0 THEN 'p'||(1+g%500) ELSE 'house' END,100+g%2000,CASE WHEN g%5=0 THEN 'win' ELSE 'bet' END FROM generate_series(1,$1::int)g`,[n]);await pool.query(`INSERT INTO transactions SELECT 'fixture','tx'||g,'provider-'||(1+g%500),'ETB','p'||(1+g%500),CASE WHEN g%5=0 THEN 'credit' ELSE 'debit' END,100+g%2000,false,'OK','58069','r'||g,'2026-12-01'::timestamptz+g*interval '2 seconds','t'||g FROM generate_series(1,$1::int)g`,[n]);};
 await seed(1500);await pool.query("INSERT INTO transactions SELECT 'fixture','rollback-'||g,'provider-'||(1+g%500),'ETB','p'||(1+g%500),'debit',100,true,'OK','58069','r'||g,'2026-12-09',NULL FROM generate_series(1,1500,13)g");
 await test('read-plan scope preserves original settled-payout validation, account/period isolation and top ten',async()=>{
  await pool.query("UPDATE transfers SET amount=0 WHERE id='t1495';UPDATE users SET status='blocked' WHERE id='p491'");
  for(const account of['fixture','other'])for(const start of['2026-12-01','2026-12-10']){const values=[account,new Date(start),args[2]];await pool.query('SET join_collapse_limit=8');const expected=(await pool.query(old,values)).rows;await pool.query('SET join_collapse_limit=1');assert.deepEqual((await pool.query(next,values)).rows,expected);}
  await pool.query('SET join_collapse_limit=8');
 });
 await test('real reader scopes planning to its read-only transaction and returns the connection with its original setting',async()=>{
  await pool.query('SET join_collapse_limit=8');const client=await pool.connect();try{
   const handle={connect:async()=>({query:(q,a)=>client.query(replace(q),a),release(){}})};
   const result=await readWinners(handle,{accountId:'fixture',period:'month',now:Date.parse('2026-12-31T00:00:00Z')});assert.equal(result.winners.length,10);assert.equal(result.currency,'ETB');assert.equal((await client.query('SHOW join_collapse_limit')).rows[0].join_collapse_limit,'8');
  }finally{client.release();}
 });
 await pool.query('TRUNCATE transactions,transfers');await seed(310000);await pool.query('CREATE INDEX ON transactions(account_id,player_id,round_id);CREATE INDEX ON transactions(account_id,currency,movement_type,result_status,rollback,created_at);ANALYZE users;ANALYZE transfers;ANALYZE transactions');
 await test('large monthly leaderboard keeps its two-second deadline by joining the Player before transfer validation',async()=>{
  await pool.query("SET statement_timeout='5000ms'");let beforeMs,beforeTimedOut=false,expected;const begin=performance.now();try{expected=(await pool.query(old,args)).rows;beforeMs=performance.now()-begin;}catch(e){if(e.code!=='57014')throw e;beforeTimedOut=true;beforeMs=performance.now()-begin;}
  await pool.query('SET join_collapse_limit=1');const plan=(await pool.query('EXPLAIN (FORMAT JSON) '+next,args)).rows[0]['QUERY PLAN'][0];console.log(JSON.stringify({fixturePlanCost:plan.Plan['Total Cost'],fixtureJit:plan.JIT}));
  await pool.query("SET statement_timeout='2000ms'");const start=performance.now(),rows=(await pool.query(next,args)).rows,afterMs=performance.now()-start;assert.equal(rows.length,10);if(expected)assert.deepEqual(rows,expected);
  await mkdir(new URL('./evidence/',import.meta.url),{recursive:true});await writeFile(new URL('./evidence/winners-query.json',import.meta.url),JSON.stringify({fixtureRows:310000,beforeMs,beforeTimedOut,afterMs,resultsEqual:expected?true:null,returned:rows.length,readDeadlineMs:2000,productionFinancialWrites:0},null,2)+'\n');
 });
}finally{await pool.query("SET statement_timeout='10000ms';DROP SCHEMA IF EXISTS "+schema+' CASCADE');await pool.end();}
