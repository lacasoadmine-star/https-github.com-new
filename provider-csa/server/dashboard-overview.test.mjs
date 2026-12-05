import test from'node:test';import assert from'node:assert/strict';import{createHash,createHmac}from'node:crypto';import{readFile,writeFile}from'node:fs/promises';import pg from'pg';
import{createDashboardOverview,overviewProof,OVERVIEW_SQL}from'./dashboard-overview.mjs';
import{DASHBOARD_OVERVIEW_PATH}from'./dashboard-contract.mjs';import{createCsaPostgresStore}from'./postgres.mjs';import{providerPlayerId}from'./contract.mjs';
const endpoint='postgres://postgres:csa-local-test-only@127.0.0.1:55432/overview_qa';
if(!endpoint.endsWith('@127.0.0.1:55432/overview_qa'))throw Error('DISPOSABLE_OVERVIEW_DATABASE_REQUIRED');
const admin=new pg.Pool({connectionString:'postgres://postgres:csa-local-test-only@127.0.0.1:55432/postgres',max:1});
if(!(await admin.query("SELECT 1 FROM pg_database WHERE datname='overview_qa'")).rowCount)await admin.query('CREATE DATABASE overview_qa');await admin.end();
const pool=new pg.Pool({connectionString:endpoint,max:6}),accountId='overview-fixture-account',otherAccount='other-account',secret='operator-fixture-only';
const tokens={owner:'1'.repeat(64),admin:'2'.repeat(64),agent:'3'.repeat(64),player:'4'.repeat(64),blocked:'5'.repeat(64),expired:'6'.repeat(64)};
const clock=()=>Date.now()+1000,playerId=providerPlayerId(accountId,'player'),cases=[];
const store=createCsaPostgresStore({pool,accountId});let readOnlyChecks=0;
const observedPool={connect:async()=>{const c=await pool.connect();return{query:async(sql,args)=>{if(sql===OVERVIEW_SQL){assert.equal((await c.query('SHOW transaction_read_only')).rows[0].transaction_read_only,'on');assert.equal((await c.query('SHOW transaction_isolation')).rows[0].transaction_isolation,'repeatable read');readOnlyChecks++;}return c.query(sql,args);},release:()=>c.release()};}};
const app=createDashboardOverview({pool:observedPool,accountId,env:{SW_OPERATOR_INSPECT_SECRET:secret},now:clock});
function request(who='owner',query='',headers={}){return new Request('https://agent.example'+DASHBOARD_OVERVIEW_PATH+query,{headers:{...(tokens[who]?{cookie:'sw_session='+tokens[who]}:{}),...headers}});}
const move=(type,id,amount,round='r1',extra={})=>({type,player_id:playerId,currency:'ETB',transaction_id:id,amount,round_id:round,game_id:'58069',...extra});
async function reset(){
 await pool.query('DROP SCHEMA IF EXISTS sw_csa CASCADE;DROP SCHEMA IF EXISTS sw_rebuild CASCADE');
 await pool.query(await readFile(new URL('./canonical-bootstrap.sql',import.meta.url),'utf8'));await pool.query(await readFile(new URL('./migration.sql',import.meta.url),'utf8'));
 for(const who of Object.keys(tokens)){
  const role=['blocked','expired'].includes(who)?'owner':who;await pool.query('INSERT INTO sw_rebuild.users(id,role,status,phone)VALUES($1,$2,$3,$4)',[who,role,who==='blocked'?'blocked':'active',who==='player'?'0911000000':null]);
  await pool.query('INSERT INTO sw_rebuild.wallets(id,balance)VALUES($1,$2)',[who,who==='player'?10000:12345]);
  await pool.query('INSERT INTO sw_rebuild.sessions(token,user_id,expires)VALUES($1,$2,$3)',[who==='admin'?tokens[who]:createHash('sha256').update(tokens[who]).digest('hex'),who,who==='expired'?0:Date.now()+3600000]);
 }
 await pool.query("INSERT INTO sw_rebuild.users(id,role,status)VALUES('house','system','active');INSERT INTO sw_rebuild.wallets(id,balance)VALUES('house',100000000)");
 await pool.query("INSERT INTO sw_csa.players(account_id,player_id,currency,user_id,email,phone)VALUES($1,$2,'ETB','player','','+251911000000')",[accountId,playerId]);
}
async function snapshot(){return JSON.stringify((await pool.query('SELECT id,balance::text FROM sw_rebuild.wallets ORDER BY id')).rows)+JSON.stringify((await pool.query('SELECT (SELECT count(*) FROM sw_csa.transactions) receipts,(SELECT count(*) FROM sw_csa.ledger_entries) journal,(SELECT count(*) FROM sw_rebuild.ledger) ledger,(SELECT count(*) FROM sw_rebuild.transfers) transfers')).rows);}
try{await test('actual PostgreSQL read-only administrative overview',async t=>{
 const check=async(name,fn)=>t.test(name,async()=>{await reset();await fn();cases.push(name);});
 await check('anonymous requests, invalid methods and caller-controlled scope never allocate a database connection',async()=>{
  const h=createDashboardOverview({pool:{connect(){throw Error('Must not connect');}},accountId,env:{}});
  assert.equal((await h(request('none'))).status,401);assert.equal((await h(new Request('https://agent.example'+DASHBOARD_OVERVIEW_PATH,{method:'POST',body:'{}'}))).status,405);
  for(const q of['?period=all','?period=day&period=month','?accountId=other','?period=day&userId=x'])assert.equal((await h(request('none',q))).status,400);
 });
 await check('only active owner/admin original sessions see aggregate data; legacy raw and hashed tokens both work',async()=>{
  for(const who of['owner','admin'])assert.equal((await app(request(who))).status,200);
  for(const who of['agent','player','blocked'])assert.equal((await app(request(who))).status,403);assert.equal((await app(request('expired'))).status,401);
 });
 await check('multiple financial legs are not reported as completed rounds or wins; reversals and refusals reconcile',async()=>{
  await store.apply(move('debit','b1',100),{strict:true});await store.apply(move('debit','b2',200),{strict:true});
  await store.apply(move('credit','w1',150),{strict:true});await store.apply(move('credit','w2',300),{strict:true});
  await store.apply(move('debit','b3',500,'r2'),{strict:true});await store.apply(move('credit','bonus',75,'r3'),{strict:true});
  await store.apply(move('rollback','refund',500,'r2'),{strict:true,originalTransactionId:'b3'});
  await store.apply(move('rollback','reverse-win',150),{strict:true,originalTransactionId:'w1'});
  await store.apply(move('debit','refused',200000,'r4'),{strict:true});await store.apply(move('debit','b1',100),{strict:true});
  const before=await snapshot(),response=await app(request()),data=await response.json(),o=data.officialBackend;
  assert.equal(response.status,200);assert.equal(o.acceptedMovementCount,'8');assert.equal(o.refusedMovementCount,'1');assert.equal(o.roundIdsSeenCount,'3');
  assert.equal(o.debitMovementCount,'3');assert.equal(o.creditMovementCount,'3');assert.equal(o.reversalMovementCount,'2');
  assert.equal(o.grossBetsMinor,'800');assert.equal(o.grossPayoutsMinor,'525');assert.equal(o.betRefundsMinor,'500');assert.equal(o.payoutReversalsMinor,'150');assert.equal(o.netGgrMovementMinor,'-75');
  assert.equal(o.wins,null);assert.equal(o.settledRounds,null);assert.equal(o.finalOutcomeCountsAvailable,false);assert.equal(await snapshot(),before);
  assert.equal(data.localEngine.settlementActive,false);assert.equal(data.localEngine.rounds,null);assert.equal(data.localEngine.benchmark.theoreticalRtpBps,9600);
  const publicText=JSON.stringify(data);for(const hidden of[secret,accountId,playerId,'balance_before','fingerprint','ledger_entries','session','@'])assert(!publicText.includes(hidden));
 });
 await check('another provider account does not contribute to this account overview',async()=>{
  const otherPlayer=providerPlayerId(otherAccount,'player');await pool.query("INSERT INTO sw_csa.players(account_id,player_id,currency,user_id,email,phone)VALUES($1,$2,'ETB','player','','+251911000000')",[otherAccount,otherPlayer]);
  await createCsaPostgresStore({pool,accountId:otherAccount}).apply({...move('credit','foreign',999),player_id:otherPlayer},{strict:true});
  const data=await(await app(request())).json();assert.equal(data.officialBackend.grossPayoutsMinor,'0');assert.equal(data.officialBackend.acceptedMovementCount,'0');
 });
 await check('operator read-only proof is time- and path-bound and cannot be replaced by the provider callback signature',async()=>{
  const ts=String(Math.floor(clock()/1000)),path=DASHBOARD_OVERVIEW_PATH+'?period=day';const proof=overviewProof(secret,ts,path);
  assert.equal((await app(request('none','?period=day',{'x-operator-time':ts,'x-operator-signature':proof}))).status,200);
  assert.equal((await app(request('none','?period=month',{'x-operator-time':ts,'x-operator-signature':proof}))).status,401);
  for(const timestamp of[String(Math.floor(clock()/1000)-31),String(Math.floor(clock()/1000)+31)])assert.equal((await app(request('none','?period=day',{'x-operator-time':timestamp,'x-operator-signature':overviewProof(secret,timestamp,path)}))).status,401);
  assert.equal((await app(request('none','',{'x-operator-time':ts,'x-operator-signature':createHmac('sha256',secret).update(ts+'.{}').digest('hex')}))).status,401);
 });
 await check('large aggregate sums remain exact strings beyond JavaScript safe integer range',async()=>{
  const n=Number.MAX_SAFE_INTEGER;await pool.query("UPDATE sw_rebuild.wallets SET balance=0 WHERE id='player'");await pool.query("UPDATE sw_rebuild.wallets SET balance=$1 WHERE id='house'",[String(n)]);
  await store.apply(move('credit','large1',n),{strict:true});await store.apply(move('debit','large2',n),{strict:true});await store.apply(move('credit','large3',n),{strict:true});
  const o=(await(await app(request())).json()).officialBackend;assert.equal(o.grossPayoutsMinor,(BigInt(n)*2n).toString());
 });
 await check('missing analytics storage fails safely without changing the existing wallet',async()=>{
  const before=await snapshot();await pool.query('DROP TABLE sw_csa.ledger_entries');const response=await app(request());assert.equal(response.status,503);assert.deepEqual(await response.json(),{status:'ERROR',error:'OVERVIEW_UNAVAILABLE'});
  assert.equal((await pool.query("SELECT balance::text FROM sw_rebuild.wallets WHERE id='player'")).rows[0].balance,'10000');assert(before.includes('10000'));
 });
 assert(readOnlyChecks>=7);
});await writeFile(new URL('./evidence/dashboard-overview-qa.json',import.meta.url),JSON.stringify({passed:cases.length,cases,actualPostgres:true,readOnlySnapshotsVerified:readOnlyChecks,productionFinancialWrites:0},null,2)+'\n');}
finally{await pool.end();}
