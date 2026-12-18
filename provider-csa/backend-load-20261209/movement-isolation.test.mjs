// Only an explicitly opted-in disposable loopback database is used.
import test from 'node:test';import assert from 'node:assert/strict';import {createHmac,randomUUID} from 'node:crypto';import{writeFile,mkdir}from'node:fs/promises';
import pg from '../server/node_modules/pg/lib/index.js';
import {createCsaPostgresStore,SQL} from '../server/postgres.mjs';import {createCsaWalletHandler} from '../server/handler.mjs';import {createWalletExpressServer} from '../server/express-server.mjs';import {withBalanceSnapshots} from '../server/balance-snapshot.mjs';import {createFairBalanceQueue} from '../server/fair-balance-queue.mjs';import {warmBalancePool} from '../server/warm-balance-pool.mjs';
if(process.env.CSA_LOCAL_FINANCE_FIXTURES!=='1')throw Error('EXPLICIT_LOCAL_FINANCE_FIXTURE_OPT_IN_REQUIRED');
const name='csa_backend_load_'+process.pid+'_qa',url='postgres://postgres:csa-local-test-only@127.0.0.1:55432/'+name;
assert.match(url,/^postgres:\/\/postgres:csa-local-test-only@127\.0\.0\.1:55432\/csa_backend_load_\d+_qa$/);
const root=new pg.Pool({connectionString:url.replace('/'+name,'/postgres'),max:1});await root.query('CREATE DATABASE '+name);
const admin=new pg.Pool({connectionString:url,max:2}),evidence=[];
try{for(const isolated of [false,true])await test((isolated?'isolated':'baseline')+' signed movements: a stalled Player must not consume another Player\'s pool slots',async()=>{
 await admin.query(`DROP SCHEMA IF EXISTS sw_csa CASCADE;DROP SCHEMA IF EXISTS sw_rebuild CASCADE;CREATE SCHEMA sw_rebuild;
 CREATE TABLE sw_rebuild.users(id text PRIMARY KEY,role text,status text,email text,phone text,country text);
 CREATE TABLE sw_rebuild.wallets(id text PRIMARY KEY,balance bigint CHECK(balance>=0));
 CREATE TABLE sw_rebuild.transfers(id text PRIMARY KEY,sender text,recipient text,amount bigint,kind text,actor text);
 CREATE TABLE sw_rebuild.ledger(transfer_id text,wallet_id text,delta bigint,PRIMARY KEY(transfer_id,wallet_id));
 CREATE TABLE sw_rebuild.sessions(token text PRIMARY KEY,user_id text,expires bigint);
 INSERT INTO sw_rebuild.users VALUES('a','player','active',NULL,NULL,NULL),('b','player','active',NULL,NULL,NULL),('house','system','active',NULL,NULL,NULL);
 INSERT INTO sw_rebuild.wallets VALUES('a',100000),('b',100000),('house',1000000000);`);
 const {readFile}=await import('node:fs/promises');await admin.query(await readFile(new URL('../server/migration.sql',import.meta.url),'utf8'));
 await admin.query("INSERT INTO sw_csa.players(account_id,player_id,currency,user_id,email,phone) VALUES('fixture','provider-a','ETB','a','a@example.test','+251911000001'),('fixture','provider-b','ETB','b','b@example.test','+251911000002')");
 const original=new pg.Pool({connectionString:url,max:6,application_name:'isolation-original'}),balance=new pg.Pool({connectionString:url,max:2,application_name:'isolation-balance'}),movements=new pg.Pool({connectionString:url,max:6,application_name:'isolation-movements'}),failures=[];
 const env={DATABASE_URL:url,CSA_KEY_ID:'fixture',CSA_SECRET:'fixture-signature-only'};
 const store=createCsaPostgresStore({pool:original,accountId:'fixture'}),handler=createCsaWalletHandler({store,keyId:env.CSA_KEY_ID,secret:env.CSA_SECRET,origin:'https://fixture.invalid',onError:r=>failures.push(r.code)});
 const app=withBalanceSnapshots({fetch:async q=>await handler.handle(q)||new Response(null,{status:404})},{pool:balance,env,...(isolated?{movementPool:movements,movementQueue:createFairBalanceQueue({concurrency:6,maxWaitMs:1000,maxPendingPerPlayer:32})}:{})});
 await warmBalancePool(original);await warmBalancePool(movements);
 const server=createWalletExpressServer(app,env);await new Promise(r=>server.listen(0,'127.0.0.1',r));const endpoint='http://127.0.0.1:'+server.address().port+'/api/csa/wallet';
 const send=async(player,id,extra={})=>{const body=JSON.stringify({type:'debit',player_id:'provider-'+player,currency:'ETB',transaction_id:id,amount:100,round_id:id,game_id:'fixture',...extra}),time=String(Math.floor(Date.now()/1000));const response=await fetch(endpoint,{method:'POST',headers:{'content-type':'application/json','x-csa-key-id':env.CSA_KEY_ID,'x-csa-timestamp':time,'x-csa-signature':createHmac('sha256',env.CSA_SECRET).update(time+'.'+body).digest('hex')},body});return response.json();};
 const blocker=await admin.connect();let pending=[];
 try{
  await blocker.query('BEGIN');await blocker.query("SELECT id FROM sw_rebuild.wallets WHERE id='a' FOR UPDATE");
  pending=Array.from({length:6},()=>send('a',randomUUID()));
  const label=isolated?'isolation-movements':'isolation-original',expected=isolated?1:6,deadline=performance.now()+2500;let waiting=[];
  while(performance.now()<deadline){waiting=(await admin.query("SELECT query FROM pg_stat_activity WHERE datname=current_database() AND application_name=$1 AND state='active' AND wait_event_type='Lock'",[label])).rows;if(waiting.length>=expected)break;await new Promise(r=>setTimeout(r,5));}
  assert.equal(waiting.length,expected,'expected financial pool admission was not observed');assert(waiting.every(row=>row.query===SQL.wallets),'financial FOR UPDATE must stay exact');
  const id=randomUUID(),began=performance.now(),result=await send('b',id),elapsedMs=Math.round(performance.now()-began);
  assert.equal(result.status,isolated?'OK':'ERROR');if(isolated){assert.equal(result.balance,99900);assert(elapsedMs<1000);assert.deepEqual(await send('b',id),result);}
  await blocker.query('ROLLBACK');const a=await Promise.all(pending);assert(a.every(r=>r.status==='OK'));
  if(isolated){
   const win=randomUUID(),refund=randomUUID();assert.deepEqual(await send('b',win,{type:'credit',amount:777}),{status:'OK',balance:100677});
   assert.deepEqual(await send('b',refund,{type:'credit',rollback:true}),{status:'OK',balance:100777});
   assert.deepEqual(await send('b',win,{type:'credit',amount:777}),{status:'OK',balance:100777});
   assert.deepEqual(await send('a',win,{type:'credit',amount:777}),{status:'ERROR'});
  }
  const wallets=(await admin.query('SELECT id,balance FROM sw_rebuild.wallets ORDER BY id')).rows;assert.equal(wallets.find(w=>w.id==='a').balance,'99400');assert.equal(wallets.find(w=>w.id==='b').balance,isolated?'100777':'100000');assert.equal(wallets.reduce((n,w)=>n+BigInt(w.balance),0n),1000200000n);
  const journal=(await admin.query('SELECT count(*)::int n FROM sw_csa.transactions')).rows[0].n;assert.equal(journal,isolated?9:6);
  assert.equal((await admin.query('SELECT sum(delta)::text net FROM sw_rebuild.ledger')).rows[0].net,'0');
  evidence.push({isolated,stalledPlayerActiveConnections:waiting.length,otherPlayerStatus:result.status,otherPlayerMs:elapsedMs,financialForUpdateExact:true,retryDoesNotDoubleDebit:isolated,canonicalBalancesReconciled:true,ledgerNet:'0',failureCodes:failures});
 }finally{await blocker.query('ROLLBACK').catch(()=>{});blocker.release();await Promise.allSettled(pending);await new Promise(r=>server.close(r));await original.end();await balance.end();await movements.end();}
});
 await mkdir(new URL('./evidence/',import.meta.url),{recursive:true});await writeFile(new URL('./evidence/movement-isolation.json',import.meta.url),JSON.stringify({scope:'Actual Express/PostgreSQL canonical component; synthetic loopback fixtures only',evidence,productionFinancialWrites:0,productionOddsChanged:false},null,2)+'\n');
}finally{await admin.end();await root.query('DROP DATABASE '+name);await root.end();}
