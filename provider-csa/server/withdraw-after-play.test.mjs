import test from 'node:test';import assert from 'node:assert/strict';import pg from 'pg';import {readFile} from 'node:fs/promises';import {createHash} from 'node:crypto';
import {createCsaPostgresStore,SQL} from './postgres.mjs';import {createWithdrawalCodeStore} from '../withdrawal-code/store.mjs';import {createCanonicalLedger} from '../withdrawal-code/canonical-ledger.mjs';import {auditWithdrawalLedger} from './withdrawal-ledger-audit.mjs';
const connectionString=process.env.CSA_QA_DATABASE_URL||'postgres://postgres:csa-local-test-only@127.0.0.1:55432/csa_qa';
if(!/^postgres:\/\/[^@]+@(?:127\.0\.0\.1|localhost):55432\/csa_qa$/.test(connectionString))throw Error('LOCAL_DISPOSABLE_DATABASE_REQUIRED');
const pool=new pg.Pool({connectionString,max:8}),pt='a'.repeat(64),at='b'.repeat(64),req=token=>new Request('https://fixture.invalid/',{headers:{cookie:'sw_session='+token}});
const ledger=createCanonicalLedger({reserveKind:'fixture_existing_reserve',settleKind:'fixture_existing_settle',refundKind:'fixture_existing_refund'});
const policy={async authorizeIssue(c,u,agent){const row=(await c.query("SELECT id FROM sw_rebuild.users WHERE id=$1 AND role='agent' AND status='active'",[agent])).rows[0];return row&&u.parent_agent_id===agent?{agentId:agent,holdWalletId:'escrow',minAmountMinor:'50000',maxAmountMinor:'3000000'}:null;},async authorizeAgent(c,u,id){const row=(await c.query("SELECT id,name FROM sw_rebuild.users WHERE public_id=$1 AND parent_agent_id=$2 AND role='player' AND status='active'",[id,u.id])).rows[0];return row?{agentId:u.id,playerId:row.id,playerName:row.name}:null;}};
const cash=createWithdrawalCodeStore({pool,keys:{v1:'isolated-fixture-key-at-least-thirty-two-bytes'},activeKeyId:'v1',policy,ledger});
const game=createCsaPostgresStore({pool,accountId:'fixture'}),movement=(type,id,amount,extra={})=>({type,player_id:'original_provider_player',currency:'ETB',transaction_id:id,amount,...extra});
const balance=async(id='player')=>BigInt((await pool.query('SELECT balance FROM sw_rebuild.wallets WHERE id=$1',[id])).rows[0].balance);
async function reset(){
 await pool.query(`DROP SCHEMA IF EXISTS sw_withdrawal_codes CASCADE;DROP SCHEMA IF EXISTS sw_csa CASCADE;DROP SCHEMA IF EXISTS sw_rebuild CASCADE;CREATE SCHEMA sw_rebuild;
 CREATE TABLE sw_rebuild.users(id text PRIMARY KEY,role text,status text,public_id text UNIQUE,parent_agent_id text,name text,email text,phone text,country text);
 CREATE TABLE sw_rebuild.wallets(id text PRIMARY KEY,balance bigint CHECK(balance>=0));CREATE TABLE sw_rebuild.sessions(token text PRIMARY KEY,user_id text,expires bigint);
 CREATE TABLE sw_rebuild.transfers(id text PRIMARY KEY,sender text,recipient text,amount bigint,kind text,actor text);
 CREATE TABLE sw_rebuild.ledger(transfer_id text,wallet_id text,delta bigint,PRIMARY KEY(transfer_id,wallet_id));
 CREATE TABLE sw_rebuild.withdrawals(id text PRIMARY KEY,user_id text,amount bigint,status text,method text);
 INSERT INTO sw_rebuild.users(id,role,status,public_id,parent_agent_id,name) VALUES('agent','agent','active',NULL,NULL,'Assigned Agent'),('player','player','active','123456','agent','Player'),('other','player','active','654321','agent','Other'),('house','system','active',NULL,NULL,NULL),('escrow','system','active',NULL,NULL,NULL);
 INSERT INTO sw_rebuild.wallets VALUES('agent',1000000),('player',0),('other',100000),('house',10000000),('escrow',0);`);
 await pool.query(await readFile(new URL('./migration.sql',import.meta.url),'utf8'));
 await pool.query(await readFile(new URL('../withdrawal-code/migration.sql',import.meta.url),'utf8'));
 for(const [token,id]of [[pt,'player'],[at,'agent']])await pool.query('INSERT INTO sw_rebuild.sessions VALUES($1,$2,$3)',[createHash('sha256').update(token).digest('hex'),id,Date.now()+3600000]);
 await pool.query("INSERT INTO sw_csa.players(account_id,player_id,currency,user_id,email,phone) VALUES('fixture','original_provider_player','ETB','player','fixture@example.test','+251911000000')");
 const c=await pool.connect();try{await c.query('BEGIN');await c.query(SQL.wallets,[['agent','player']]);await c.query(SQL.transfer,['agent','player','100000','fixture-real-ledger-deposit','agent_transfer','agent']);await c.query('COMMIT');}finally{c.release();}
}
const issue=(key,amount='1200')=>cash.issue(req(pt),{key,amount,agent_id:'agent'}),params=t=>({id:t.id,player_id:'123456',code:t.cash_code,confirm_cash_paid:true});
test('official ETB movements and existing withdrawal engine share the original canonical wallet and ledger',async t=>{
 try{
  await t.test('deposit, bet, win and rollback produce a withdrawable current balance including profits above the deposit',async()=>{
   await reset();await game.apply(movement('debit','bet',50000));await game.apply(movement('credit','win',100000));await game.apply(movement('debit','cancelled',10000));await game.apply(movement('credit','refund',10000,{rollback:true}));
   assert.equal(await balance(),150000n);const tickets=await Promise.all(Array.from({length:12},()=>issue('profit-withdrawal-key')));assert.equal(new Set(tickets.map(x=>x.id)).size,1);assert.equal(await balance(),30000n);assert.equal(await balance('escrow'),120000n);
   assert.deepEqual(await game.apply(movement('debit','held-money-bet',40000)),{status:'INSUFFICIENT_FUNDS',balance:30000});
   await game.apply(movement('credit','late-win',5000));assert.equal(await balance(),35000n);
   const done=await Promise.all(Array.from({length:4},()=>cash.settle(req(at),params(tickets[0]))));assert(done.every(x=>x.status==='settled'));assert.equal(await balance(),35000n);assert.equal(await balance('escrow'),0n);assert.equal(await balance('agent'),1020000n);assert.equal(await balance('other'),100000n);
   const sums=(await pool.query('SELECT transfer_id,sum(delta)::text net,count(*)::int legs FROM sw_rebuild.ledger GROUP BY transfer_id')).rows;assert(sums.every(r=>r.net==='0'&&r.legs===2));assert.equal((await pool.query('SELECT count(*)::int n FROM sw_rebuild.wallets')).rows[0].n,5);
  });
  await t.test('a 20,000 ETB award becomes withdrawable once under the unchanged agent policy',async()=>{
   await reset();
   const award=movement('credit','official-award',2000000,{game_id:'58069',round_id:'same',reason:'win'});
   const replies=await Promise.all(Array.from({length:8},()=>game.apply(award)));
   assert(replies.every(x=>x.status==='OK'&&x.balance===2100000));
   const ticket=await issue('twenty-thousand-withdraw','20000');
   assert.equal(ticket.status,'pending');
   assert.equal(await balance(),100000n);
   assert.equal(await balance('escrow'),2000000n);
   assert.deepEqual(await game.apply(award),{status:'OK',balance:100000});
   assert.equal((await cash.settle(req(at),params(ticket))).status,'settled');
   assert.equal(await balance('escrow'),0n);
   assert.equal(await balance('other'),100000n);
   assert.equal((await pool.query('SELECT sum(delta)::text net FROM sw_rebuild.ledger')).rows[0].net,'0');
  });
  await t.test('a wager racing a withdrawal cannot reserve or spend more than the same Player owns',async()=>{
   await reset();const results=await Promise.allSettled([game.apply(movement('debit','race-bet',60000)),issue('race-withdrawal-key','800')]);
   const accepted=results.filter(r=>r.status==='fulfilled'&&(r.value.status==='OK'||r.value.status==='pending'));assert.equal(accepted.length,1);assert(await balance()>=0n);assert.equal(await balance('other'),100000n);
   assert.equal((await pool.query('SELECT sum(delta)::text net FROM sw_rebuild.ledger')).rows[0].net,'0');
  });
  await t.test('cancel after gameplay refunds the original reservation once; no stale starting balance is restored',async()=>{
   await reset();await game.apply(movement('debit','stake',10000));await game.apply(movement('credit','payout',20000));const ticket=await issue('cancel-withdrawal-key','500');await game.apply(movement('credit','later-payout',7000));
   await Promise.all([cash.cancel(req(pt),ticket.id),cash.cancel(req(pt),ticket.id)]);assert.equal(await balance(),117000n);assert.equal(await balance('escrow'),0n);assert.equal(await balance('other'),100000n);
  });
  await t.test('read-only native reservation audit detects an amount mismatch without changing money or exposing an identity',async()=>{
   await reset();const logs=[];await pool.query("INSERT INTO sw_rebuild.withdrawals VALUES('audit-fixture','player',1,'pending','agent')");
   await auditWithdrawalLedger(()=>new pg.Pool({connectionString,max:1}),r=>logs.push(r));assert.deepEqual(logs.at(-1),{event:'superwin_native_withdrawal_ledger_audit',pending:1,inconsistent:1,readOnly:true,financialWrites:0});assert.equal(await balance(),100000n);assert.doesNotMatch(JSON.stringify(logs),/player|agent|100000|audit-fixture/);
  });
 }finally{await pool.end();}
});
