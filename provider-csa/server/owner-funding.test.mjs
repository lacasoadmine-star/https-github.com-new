import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import pg from 'pg';
import {createOwnerFunding,fundingAmount,AGENT_ORIGIN,FUNDING_PATH} from './owner-funding.mjs';

// This suite only connects to a disposable loopback database.
const pool=new pg.Pool({connectionString:'postgres://postgres:local-test-only@127.0.0.1:55432/funding_qa',max:24});
const tokens={owner:'1'.repeat(64),owner2:'2'.repeat(64),agent:'3'.repeat(64),player:'4'.repeat(64),cashier:'5'.repeat(64),blocked:'6'.repeat(64),expired:'7'.repeat(64)};
const app=createOwnerFunding({pool});
const body=(extra={})=>({amount:'1250.25',notes:'Owner funding test',key:randomUUID(),confirmed:true,...extra});
const request=(who='owner',data,origin=AGENT_ORIGIN)=>new Request(AGENT_ORIGIN+FUNDING_PATH,{method:data?'POST':'GET',headers:{...(tokens[who]?{cookie:'sw_session='+tokens[who]}:{}),origin,'content-type':'application/json'},...(data?{body:JSON.stringify(data)}:{})});
const balance=async id=>BigInt((await pool.query('SELECT balance FROM sw_rebuild.wallets WHERE id=$1',[id])).rows[0].balance);
async function reset(){
 await pool.query(`DROP SCHEMA IF EXISTS sw_rebuild CASCADE; CREATE SCHEMA sw_rebuild;
 CREATE TABLE sw_rebuild.users(id text PRIMARY KEY,username text,name text,role text,status text,public_id text);
 CREATE TABLE sw_rebuild.sessions(token text PRIMARY KEY,user_id text REFERENCES sw_rebuild.users(id),expires bigint);
 CREATE TABLE sw_rebuild.wallets(id text PRIMARY KEY,balance bigint NOT NULL CHECK(balance>=0 OR id='external-clearing'),credit_limit bigint NOT NULL DEFAULT 0);
 CREATE TABLE sw_rebuild.transfers(id text PRIMARY KEY,sender text REFERENCES sw_rebuild.wallets(id),recipient text REFERENCES sw_rebuild.wallets(id),amount bigint CHECK(amount>0),kind text,actor text,notes text,created_at timestamptz DEFAULT now(),CHECK(sender<>recipient));
 CREATE TABLE sw_rebuild.ledger(id bigserial PRIMARY KEY,transfer_id text REFERENCES sw_rebuild.transfers(id),wallet_id text REFERENCES sw_rebuild.wallets(id),delta bigint,UNIQUE(transfer_id,wallet_id));
 CREATE TABLE sw_rebuild.transfer_funding(transfer_id text PRIMARY KEY REFERENCES sw_rebuild.transfers(id),funding text CHECK(funding IN('balance','credit_line')));
 CREATE TABLE sw_rebuild.audit(id bigserial PRIMARY KEY,actor text,event text,target text,details jsonb,created_at timestamptz DEFAULT now());
 CREATE TABLE sw_rebuild.notifications(id text PRIMARY KEY,user_id text REFERENCES sw_rebuild.users(id),message text);
 INSERT INTO sw_rebuild.wallets(id,balance)VALUES('external-clearing',-1000);`);
 for(const [id,token]of Object.entries(tokens)){
  const role=['owner','owner2','blocked','expired'].includes(id)?'owner':id;
  await pool.query('INSERT INTO sw_rebuild.users VALUES($1,$1,$1,$2,$3,$4)',[id,role,id==='blocked'?'blocked':'active',String(100001+Object.keys(tokens).indexOf(id))]);
  await pool.query('INSERT INTO sw_rebuild.wallets(id,balance) VALUES($1,$2)',[id,id==='owner'?8504000:0]);
  await pool.query('INSERT INTO sw_rebuild.sessions VALUES($1,$2,$3)',[createHash('sha256').update(token).digest('hex'),id,id==='expired'?1:Date.now()+3600000]);
 }
}
await test('owner funding on real isolated PostgreSQL',async t=>{
 const check=(name,run)=>t.test(name,async()=>{await reset();await run();});
 await check('exact decimal parsing and rejected malformed amounts',async()=>{assert.equal(fundingAmount('500000000'),50000000000n);assert.equal(fundingAmount('0.01'),1n);for(const n of ['0','-1','1e4','NaN','Infinity','1.001','1000000001',' 1',1,null])assert.throws(()=>fundingAmount(n));});
 await check('guests, agents, cashiers, players, expired and inactive owners cannot read or fund',async()=>{for(const who of ['guest','agent','cashier','player','blocked','expired'])for(const data of [undefined,body()])assert.ok([401,403].includes((await app(request(who,data))).status));assert.equal(await balance('owner'),8504000n);});
 await check('origin, payload, amount and explicit confirmation are enforced before writes',async()=>{assert.equal((await app(request('owner',body(),'https://superwin-player.apdiy61.workers.dev'))).status,403);for(const extra of [{confirmed:false},{amount:'-1'},{key:'bad'},{recipient:'owner2'},{notes:'x'.repeat(301)}])assert.equal((await app(request('owner',body(extra)))).status,400);assert.equal(await balance('owner'),8504000n);});
 await check('adds only to the signed-in owner, with a balanced original ledger and receipt',async()=>{const r=await app(request('owner',body()));assert.equal(r.status,200);const result=await r.json();assert.equal(result.balance_minor,'8629025');assert.equal(result.receipt.before_minor,'8504000');assert.equal(result.receipt.after_minor,'8629025');assert.equal(result.history.length,1);assert.equal(await balance('owner2'),0n);assert.equal(await balance('agent'),0n);assert.equal(await balance('external-clearing'),-126025n);assert.deepEqual((await pool.query('SELECT count(*)::int legs,sum(delta)::text net FROM sw_rebuild.ledger')).rows[0],{legs:2,net:'0'});assert.equal((await pool.query('SELECT kind FROM sw_rebuild.transfers')).rows[0].kind,'admin_credit_allocation');});
 await check('twenty simultaneous retries credit once and preserve the receipt after later spending',async()=>{const payload=body();const results=await Promise.all(Array.from({length:20},async()=>{const r=await app(request('owner',payload));assert.equal(r.status,200);return r.json();}));assert.equal(results.filter(r=>!r.replayed).length,1);assert.equal(await balance('owner'),8629025n);await pool.query("UPDATE sw_rebuild.wallets SET balance=balance-50000 WHERE id='owner'");const retry=await (await app(request('owner',payload))).json();assert.equal(retry.replayed,true);assert.equal(retry.balance_minor,'8579025');assert.equal((await pool.query('SELECT count(*)::int n FROM sw_rebuild.transfers')).rows[0].n,1);});
 await check('concurrent distinct requests add both amounts without a lost update',async()=>{const results=await Promise.all([app(request('owner',body({amount:'10'}))),app(request('owner',body({amount:'20'})))]);assert.ok(results.every(r=>r.status===200));assert.equal(await balance('owner'),8507000n);});
 await check('a reused key with different details is refused; different owners are isolated',async()=>{const payload=body();await app(request('owner',payload));assert.equal((await app(request('owner',{...payload,amount:'2'}))).status,409);assert.equal((await app(request('owner',{...payload,notes:'changed'}))).status,409);assert.equal((await app(request('owner2',payload))).status,200);const state=await (await app(request('owner2'))).json();assert.equal(state.history.length,1);assert.equal(state.history[0].owner_id,'owner2');});
 await check('audit failure rolls back balances and every financial record',async()=>{await pool.query("CREATE FUNCTION sw_rebuild.reject_audit() RETURNS trigger LANGUAGE plpgsql AS $$BEGIN RAISE EXCEPTION 'fixture failure';END$$;CREATE TRIGGER reject_audit BEFORE INSERT ON sw_rebuild.audit FOR EACH ROW EXECUTE FUNCTION sw_rebuild.reject_audit()");assert.equal((await app(request('owner',body()))).status,503);assert.equal(await balance('owner'),8504000n);assert.equal(await balance('external-clearing'),-1000n);for(const table of ['transfers','ledger','notifications','transfer_funding'])assert.equal((await pool.query('SELECT count(*)::int n FROM sw_rebuild.'+table)).rows[0].n,0);});
 await check('funded balance remains available in the original wallet for agent and player transfers',async()=>{await app(request('owner',body({amount:'100'})));const c=await pool.connect();try{await c.query('BEGIN');await c.query("SELECT id FROM sw_rebuild.wallets WHERE id IN('owner','agent','player') ORDER BY id FOR UPDATE");await c.query("UPDATE sw_rebuild.wallets SET balance=balance-10000 WHERE id='owner'");await c.query("UPDATE sw_rebuild.wallets SET balance=balance+4000 WHERE id='agent'");await c.query("UPDATE sw_rebuild.wallets SET balance=balance+6000 WHERE id='player'");await c.query('COMMIT');}finally{c.release();}assert.equal(await balance('owner'),8504000n);assert.equal(await balance('agent'),4000n);assert.equal(await balance('player'),6000n);});
});
await pool.end();
