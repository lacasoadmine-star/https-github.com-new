import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {isolatedDatabase} from '../core-owner-spin-20261210/local-db.mjs';
import {createAgentRegistration} from '../server/agent-registration.mjs';

test('delegated agent finance on disposable PostgreSQL',async t=>{
 const db=await isolatedDatabase('agent_access'),pool=db.pool;
 try{
 await pool.query(`CREATE SCHEMA sw_rebuild;SET search_path=sw_rebuild,public;
 CREATE TABLE users(id text PRIMARY KEY,public_id bigint UNIQUE,username text,role text,status text,tier text,parent_id text);
 CREATE TABLE sessions(token text,user_id text,expires bigint);
 CREATE TABLE wallets(id text PRIMARY KEY,balance bigint NOT NULL);
 CREATE TABLE audit(id bigserial PRIMARY KEY,actor text,event text,target text,details jsonb);
 CREATE TABLE account_limits(user_id text PRIMARY KEY,max_balance bigint,max_deposit bigint);
 CREATE TABLE credit_facilities(user_id text PRIMARY KEY,funder_id text,wallet_id text NOT NULL REFERENCES wallets(id),capacity bigint,outstanding bigint DEFAULT 0);
 CREATE TABLE transfers(id text PRIMARY KEY,sender text,recipient text,amount bigint,kind text,actor text,notes text,created_at timestamptz DEFAULT now());
 CREATE TABLE ledger(transfer_id text,wallet_id text,delta bigint);
 CREATE TABLE commission_items(source_id text);`);
 await pool.query(await readFile(new URL('../server/agent-schema.sql',import.meta.url),'utf8'));
 const actors=['owner','super_admin','master_agent','super_agent','agent','sub_agent','cashier','player','peer'];
 for(const [i,id] of actors.entries()){
  const role=['owner','cashier','player'].includes(id)?id:'agent';
  await pool.query("INSERT INTO sw_rebuild.users VALUES($1,$2,$1,$3,'active',$4,$5)",[id,100+i,role,id==='peer'?'super_admin':id,id==='owner'?null:'owner']);
  await pool.query("INSERT INTO sw_rebuild.sessions VALUES($1,$2,$3)",[String(i+1).repeat(64),id,Date.now()+3600000]);
  await pool.query("INSERT INTO sw_rebuild.wallets VALUES($1,10000)",[id]);
 }
 const errors=[];
 const handle=createAgentRegistration({pool,env:{CSA_SECRET:'fixture'},onError:e=>errors.push(e)});
 const body=(action,target='master_agent',extra={})=>({action,public_id:String(100+actors.indexOf(target)),username:target,request_id:randomUUID(),...extra});
 async function call(b,actor='super_admin'){
  const res=await handle(new Request('https://fixture/api/agent-creation',{method:'POST',headers:{origin:'https://agent.superwinn.net',cookie:'sw_session='+String(actors.indexOf(actor)+1).repeat(64),'content-type':'application/json'},body:JSON.stringify(b)}));
  const value=await res.json();
  assert.notEqual(res.status,503,JSON.stringify(errors));
  return {...value,status:res.status};
 }
 const balance=async id=>Number((await pool.query('SELECT balance FROM sw_rebuild.wallets WHERE id=$1',[id])).rows[0].balance);
 await t.test('cross-tree search is scoped to the four tiers, no delegation or owner access',async()=>{
  const result=await call({action:'directory'});
  assert.deepEqual(result.accounts.map(r=>r.username),actors.slice(2,6));
  for(const a of actors.slice(2,8))assert.equal((await call({action:'directory'},a)).status,403);
  for(const target of ['owner','super_admin','peer','cashier','player']){
   for(const action of ['deposit','credit','rates','pay'])assert.equal((await call(body(action,target))).status,403);
  }
  assert.equal((await call(body('deposit','super_admin',{amount:'200'}),'owner')).status,200);
  assert.equal((await call(body('deposit','agent',{amount:'200',funding:'owner'}))).status,400);
 });
 await t.test('deposits debit only the caller, check limits and post once under concurrent retries',async()=>{
  const b=body('deposit','master_agent',{amount:'500'});
  const results=await Promise.all(Array.from({length:5},()=>call(b)));
  assert.equal(results.filter(r=>r.ok&&!r.replayed).length,1);
  assert.equal(await balance('super_admin'),9700);assert.equal(await balance('master_agent'),10500);
  assert.equal((await call({...b,amount:'501'})).status,409);
  assert.equal((await call(body('deposit','agent',{amount:'99999'}))).status,409);
  await pool.query("INSERT INTO sw_rebuild.account_limits VALUES('agent',10500,100)");
  assert.equal((await call(body('deposit','agent',{amount:'101'}))).status,409);
 });
 await t.test('credit uses a real reserve and never releases used funds to an administrator',async()=>{
  const b=body('credit','sub_agent',{previous:'0',limit:'1000'});
  assert.equal((await call(b)).status,200);
  assert.equal(await balance('credit-line:sub_agent'),1000);
  assert.equal((await call(b)).replayed,true);
  assert.equal((await call(body('credit','sub_agent',{previous:'1000',limit:'500'}),'owner')).status,200);
  assert.equal(await balance('super_admin'),9200);assert.equal(await balance('owner'),9800);
  await pool.query("UPDATE sw_rebuild.credit_facilities SET outstanding=300 WHERE user_id='sub_agent'");
  assert.equal((await call(body('credit','sub_agent',{previous:'500',limit:'100'}))).status,409);
 });
 await t.test('rates apply only to future transactions and settlement cannot pay twice',async()=>{
  const post=id=>pool.query("INSERT INTO sw_rebuild.transfers(id,actor,sender,recipient,kind,amount) VALUES($1,'super_agent','super_agent','player','agent_transfer',1000)",[id]);
  await post('before');
  const rates=body('rates','super_agent',{policy:'1',deposit:900,withdrawal:500});
  assert.equal((await call(rates)).status,200);assert.equal((await call({...rates,request_id:randomUUID()})).status,409);
  await post('after');
  const row=(await call({action:'directory',q:'super_agent'})).accounts[0];
  assert.equal(row.pending,'170');
  const pay=body('pay','super_agent',{amount:'170'});
  assert.equal((await call(pay)).status,200);
  assert.equal((await call(pay)).replayed,true);
  assert.equal((await call({...pay,request_id:randomUUID()})).status,409);
  assert.equal(await balance('super_agent'),10170);
  assert.equal((await pool.query('SELECT sum(delta) net FROM sw_rebuild.ledger')).rows[0].net,'0');
  assert.equal((await pool.query('SELECT count(*) FROM sw_rebuild.ledger')).rows[0].count,'10');
 });
 await t.test('a confirmed tier change immediately removes global scope without changing sessions or existing children',async()=>{
  await pool.query("UPDATE sw_rebuild.users SET parent_id='super_admin' WHERE id='sub_agent'");
  await pool.query(`INSERT INTO sw_rebuild.audit(actor,event,target,details) VALUES('owner','owner_access_change','super_admin','{"action":"tier","value":"master_agent"}')`);
  assert.equal((await call({action:'directory'})).status,403);
  assert.equal((await call(body('deposit','master_agent',{amount:'100'}))).status,403);
  assert.equal((await pool.query("SELECT parent_id FROM sw_rebuild.users WHERE id='sub_agent'")).rows[0].parent_id,'super_admin');
  assert.equal((await pool.query('SELECT count(*) FROM sw_rebuild.sessions')).rows[0].count,'9');
 });
 await t.test('a failed ledger write rolls back both balances and the transfer',async()=>{
  const before=await balance('owner'),other=await balance('master_agent');
  await pool.query(`CREATE FUNCTION sw_rebuild.fail_ledger() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'fixture'; END $$;
   CREATE TRIGGER fail_ledger BEFORE INSERT ON sw_rebuild.ledger FOR EACH ROW EXECUTE FUNCTION sw_rebuild.fail_ledger()`);
  const b=body('deposit','master_agent',{amount:'100'});
  const res=await handle(new Request('https://fixture/api/agent-creation',{method:'POST',headers:{origin:'https://agent.superwinn.net',cookie:'sw_session='+'1'.repeat(64),'content-type':'application/json'},body:JSON.stringify(b)}));
  assert.equal(res.status,503);assert.equal(await balance('owner'),before);assert.equal(await balance('master_agent'),other);
  assert.equal((await pool.query('SELECT count(*) FROM sw_rebuild.transfers')).rows[0].count,'7');
  await pool.query('DROP TRIGGER fail_ledger ON sw_rebuild.ledger');
  assert.equal((await call(b,'owner')).status,200);
 });
 }finally{await db.close();}
});
