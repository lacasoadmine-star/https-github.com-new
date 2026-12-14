import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createManagementFinance} from '../server/management-finance.mjs';
import {isolatedDatabase} from '../core-owner-spin-20261210/local-db.mjs';

test('read-only financial reporting preserves canonical funds and hierarchy boundaries',async t=>{
 const db=await isolatedDatabase('management_finance'),pool=db.pool,at=Date.UTC(2026,11,14,12),errors=[],tokens={},queries=[];
 await pool.query(`CREATE SCHEMA sw_rebuild;CREATE SCHEMA sw_agent;
 CREATE TABLE sw_rebuild.users(id text PRIMARY KEY,public_id bigint GENERATED ALWAYS AS IDENTITY(START WITH 100000),username text,name text,role text,status text,parent_id text);
 CREATE TABLE sw_rebuild.sessions(token text PRIMARY KEY,user_id text,expires bigint);
 CREATE TABLE sw_rebuild.wallets(id text PRIMARY KEY,balance bigint);
 CREATE TABLE sw_rebuild.credit_facilities(user_id text PRIMARY KEY,capacity bigint,outstanding bigint);
 CREATE TABLE sw_rebuild.audit(id bigserial PRIMARY KEY,actor text,event text,target text,details jsonb,created_at timestamptz DEFAULT now());
 CREATE TABLE sw_rebuild.transfers(id text PRIMARY KEY,sender text,recipient text,amount bigint,kind text,created_at timestamptz DEFAULT now());
 CREATE TABLE sw_rebuild.ledger(transfer_id text,wallet_id text,delta bigint,PRIMARY KEY(transfer_id,wallet_id));
 CREATE TABLE sw_agent.commissions(source_id text,agent_id text,amount bigint,settlement_id text,earned_at timestamptz);
 INSERT INTO sw_rebuild.wallets VALUES('house',0),('external-clearing',0);`);
 const people=[['owner','owner',null],['master','agent','owner'],['super','agent','master'],['agent','agent','super'],['sub','agent','agent'],['player','player','sub'],['foreign','agent',null],['cashier','cashier','sub'],['blocked','agent',null]];
 for(const[i,[id,role,parent]]of people.entries()){
  tokens[id]=(i+1).toString(16).repeat(64);
  await pool.query("INSERT INTO sw_rebuild.users(id,username,name,role,status,parent_id)VALUES($1,$1,$1,$2,$3,$4)",[id,role,id==='blocked'?'blocked':'active',parent]);
  await pool.query('INSERT INTO sw_rebuild.sessions VALUES($1,$2,$3)',[createHash('sha256').update(tokens[id]).digest('hex'),id,at+100000]);
  await pool.query('INSERT INTO sw_rebuild.wallets VALUES($1,$2)',[id,id==='agent'?'9007199254740993':'123456']);
 }
 await pool.query("INSERT INTO sw_rebuild.credit_facilities VALUES('agent',100000,25000),('super',200000,100000)");
 await pool.query("INSERT INTO sw_rebuild.audit(actor,event,target,details)VALUES('owner','owner_access_change','master','{\"action\":\"tier\",\"value\":\"master_agent\"}'),('owner','owner_access_change','super','{\"action\":\"tier\",\"value\":\"super_agent\"}')");
 await pool.query(`INSERT INTO sw_agent.commissions VALUES('one','agent',12345,NULL,'2026-12-13'),('two','agent',23456,'paid','2026-12-12'),('old','agent',111,NULL,'2025-01-01'),('three','sub',500,NULL,'2026-12-13'),('four','foreign',999,NULL,'2026-12-13'),('five','owner',42,NULL,'2026-12-13');
 INSERT INTO sw_rebuild.transfers(id,sender,recipient,amount,kind,created_at)VALUES('b','player','house',100000,'bet','2026-12-13'),('w','house','player',40000,'win','2026-12-13'),('r','house','player',5000,'refund','2026-12-13'),('rb','player','house',1000,'rollback','2026-12-13'),('deposit','external-clearing','player',999999,'telebirr_deposit','2026-12-13'),('admin','external-clearing','house',900000,'admin_credit_allocation','2026-12-13');
 INSERT INTO sw_rebuild.ledger VALUES('b','house',100000),('b','player',-100000),('w','house',-40000),('w','player',40000),('r','house',-5000),('r','player',5000),('rb','house',1000),('rb','player',-1000),('deposit','external-clearing',-999999),('deposit','player',999999),('admin','house',900000),('admin','external-clearing',-900000);
 INSERT INTO sw_rebuild.audit(actor,event,details,created_at)VALUES('owner','owner_recorded_expense','{"amount_minor":"1250"}','2026-12-13');`);
 const snapshot=async()=>JSON.stringify((await pool.query("SELECT 'wallets' name,jsonb_agg(to_jsonb(w) ORDER BY id) data FROM sw_rebuild.wallets w UNION ALL SELECT 'ledger',jsonb_agg(to_jsonb(l) ORDER BY transfer_id,wallet_id) FROM sw_rebuild.ledger l UNION ALL SELECT 'commissions',jsonb_agg(to_jsonb(c) ORDER BY source_id) FROM sw_agent.commissions c UNION ALL SELECT 'audit',jsonb_agg(to_jsonb(a) ORDER BY id) FROM sw_rebuild.audit a")).rows);
 const before=await snapshot();
 const observed={async connect(){const c=await pool.connect();return{release:()=>c.release(),async query(sql,params){queries.push(sql);const result=await c.query(sql,params);if(sql.startsWith('BEGIN'))assert.equal((await c.query('SHOW transaction_read_only')).rows[0].transaction_read_only,'on');return result;}};}};
 const handler=createManagementFinance({pool:observed,now:()=>at,onError:e=>errors.push(e)});
 const call=async(id,query='',method='GET')=>{const response=await handler(new Request('https://fixture/api/management-finance'+query,{method,headers:{cookie:'sw_session='+(tokens[id]||'')}}));return{status:response.status,headers:response.headers,data:await response.json()};};
 try{
  await t.test('rejects guests, players, blocked staff, mutations and invalid filters',async()=>{
   assert.equal((await call('guest')).status,401);assert.equal((await call('player')).status,403);assert.equal((await call('blocked')).status,403);
   for(const method of['POST','PUT','DELETE'])assert.equal((await call('owner','',method)).status,405);
   for(const query of['?summary=0','?summary=1&q=agent','?from=2026-02-30','?from=2026-12-14&to=2026-12-01','?q=a&q=b','?user_id=foreign','?after=9223372036854775808'])assert.equal((await call('owner',query)).status,400,query);
   assert.equal(await handler(new Request('https://fixture/api/me')),null);
  });
  await t.test('summary shows exact own values and does not include network funds',async()=>{
   const r=await call('agent','?summary=1');assert.equal(r.status,200,JSON.stringify(r.data));assert.equal(r.headers.get('cache-control'),'private, no-store');
   assert.deepEqual(r.data.self,{balance_minor:'9007199254740993',credit_capacity_minor:'100000',credit_outstanding_minor:'25000',credit_available_minor:'75000',commission_earned_minor:'35912',commission_pending_minor:'12456',commission_paid_minor:'23456'});
   assert(!Object.hasOwn(r.data,'accounts'));assert(!Object.hasOwn(r.data,'profit'));assert.equal((await call('owner','?summary=1')).data.self.commission_pending_minor,'42');
  });
  await t.test('agents see only self and descendants, with scoped credit and commissions',async()=>{
   const before=queries.length,r=await call('super');assert.equal(r.status,200,JSON.stringify(r.data));assert.deepEqual(r.data.accounts.map(a=>a.id),['super','agent','sub','player','cashier']);assert.equal(r.data.profit,null);
   assert(!queries.slice(before).some(q=>q.includes("l.wallet_id='house'")));
   const row=r.data.accounts.find(a=>a.id==='agent');assert.equal(row.credit_available_minor,'75000');assert.equal(row.commission_pending_minor,'12456');assert.equal(row.commission_period_minor,'35801');assert.equal(row.commission_period_paid_minor,'23456');
   assert.equal((await call('super','?q=foreign')).data.accounts.length,0);assert.equal((await call('cashier')).data.accounts.length,1);
  });
  await t.test('existing account wallet view resolves one permitted account and hides foreign accounts',async()=>{
   const r=await call('super','?account_id=agent');assert.equal(r.status,200);assert.equal(r.data.accounts.length,1);assert.equal(r.data.accounts[0].commission_earned_minor,'35912');assert.equal(r.data.accounts[0].commission_paid_minor,'23456');
   assert.equal((await call('super','?account_id=foreign')).status,404);assert.equal((await call('owner','?account_id=foreign')).data.accounts[0].id,'foreign');assert.equal((await call('owner','?account_id=')).status,400);
  });
  await t.test('Owner report includes reversals and costs, excludes funding from revenue',async()=>{
   const r=await call('owner');assert.equal(r.status,200,JSON.stringify(r.data));assert.equal(r.data.accounts.length,people.length);
   assert.equal(r.data.profit.ggr_minor,'56000');assert.equal(r.data.profit.adjustments_minor,'-4000');assert.equal(r.data.profit.bets_minor,'100000');assert.equal(r.data.profit.returns_minor,'40000');assert.equal(r.data.profit.commission_minor,'37342');assert.equal(r.data.profit.recorded_costs_minor,'1250');assert.equal(r.data.profit.net_after_recorded_costs_minor,'17408');
   const empty=await call('owner','?from=2024-01-01&to=2024-12-31');assert.equal(empty.data.profit.ggr_minor,'0');assert.equal(empty.data.accounts.find(a=>a.id==='agent').commission_pending_minor,'12456');assert.equal(empty.data.accounts.find(a=>a.id==='agent').commission_period_minor,'0');
  });
  await t.test('large account directories are paginated without missing or duplicate accounts',async()=>{
   await pool.query("INSERT INTO sw_rebuild.users(id,username,name,role,status,parent_id)SELECT 'fixture-'||i,'fixture-'||i,'fixture','player','active','sub' FROM generate_series(1,105)i");
   const seen=[];let after='';do{const r=await call('master',after?'?after='+after:'');assert.equal(r.status,200);seen.push(...r.data.accounts.map(a=>a.id));after=r.data.next;}while(after);
   assert.equal(seen.length,111);assert.equal(new Set(seen).size,111);assert(!seen.includes('foreign'));assert.equal((await call('owner','?q=fixture-105')).data.accounts[0].balance_minor,null);
  });
  await t.test('all report reads leave wallets, ledger, commissions and audit intact',async()=>{assert.equal(await snapshot(),before);assert(!queries.some(q=>/^\s*(?:INSERT|UPDATE|DELETE|CREATE|ALTER|DROP)\b/i.test(q)));assert.deepEqual(errors,[]);});
 }finally{await db.close();}
});
