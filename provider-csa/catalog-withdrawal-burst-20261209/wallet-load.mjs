import {fork} from 'node:child_process';
// Deliberate disposable component stress test, never a production load runner.
// 20,000 virtual Players; at most 4,000 HTTP connections are in flight.
import http from 'node:http';import assert from 'node:assert/strict';
import {createRequire} from 'node:module';import {createHmac} from 'node:crypto';
import {performance} from 'node:perf_hooks';import {readFile,writeFile} from 'node:fs/promises';
import {createCsaWalletHandler} from '../server/handler.mjs';
import {createCsaPostgresStore} from '../server/postgres.mjs';
import {createWalletExpressServer} from '../server/express-server.mjs';
import {withBalanceSnapshots} from '../server/balance-snapshot.mjs';
import {createFairBalanceQueue} from '../server/fair-balance-queue.mjs';
const {Pool,Client}=createRequire(new URL('../server/package.json',import.meta.url))('pg');
const queued=process.argv.includes('--queue'),snapshot=process.argv.includes('--snapshot'),paced=process.argv.includes('--paced'),database=process.argv.find(x=>x.startsWith('--db='))?.slice(5)||(queued?'csa_followup_queue_qa':'csa_followup_baseline_qa');
if(!/^csa_followup_[a-z0-9_]{1,40}_qa$/.test(database))throw Error('LOCAL_DISPOSABLE_DATABASE_NAME_REQUIRED');
const connectionString='postgres://postgres@127.0.0.1:55432/'+database;
const admin=new Client({connectionString:'postgres://postgres@127.0.0.1:55432/postgres'});
await admin.connect();
if((await admin.query('SELECT 1 FROM pg_database WHERE datname=$1',[database])).rowCount)throw Error('Use a fresh disposable load database; this runner never resets an existing database');
await admin.query('CREATE DATABASE '+database);await admin.end();
const pool=new Pool({connectionString,max:6,connectionTimeoutMillis:2000,idleTimeoutMillis:10000});
const snapshotPool=snapshot?new Pool({connectionString,max:queued?16:8,connectionTimeoutMillis:1000,idleTimeoutMillis:10000}):null;
const players=20000,connections=paced?1000:4000,accountId='load-fixture',secret='local-load-fixture-only';
await pool.query(`CREATE SCHEMA sw_rebuild;
 CREATE TABLE sw_rebuild.users(id text PRIMARY KEY,role text,status text,email text,phone text,country text,username text);
 CREATE TABLE sw_rebuild.wallets(id text PRIMARY KEY REFERENCES sw_rebuild.users(id),balance bigint CHECK(balance>=0));
 CREATE TABLE sw_rebuild.sessions(token text PRIMARY KEY,user_id text,expires bigint);
 CREATE TABLE sw_rebuild.transfers(id text PRIMARY KEY,sender text,recipient text,amount bigint,kind text,actor text);
 CREATE TABLE sw_rebuild.ledger(transfer_id text,wallet_id text,delta bigint,PRIMARY KEY(transfer_id,wallet_id));
 INSERT INTO sw_rebuild.users SELECT 'load_user_'||n,'player','active',NULL,NULL,NULL,NULL FROM generate_series(1,20000) n;
 INSERT INTO sw_rebuild.users(id,role,status) VALUES('house','system','active');
 INSERT INTO sw_rebuild.wallets SELECT 'load_user_'||n,10000+n FROM generate_series(1,20000) n;
 INSERT INTO sw_rebuild.wallets VALUES('house',1000000000);`);
await pool.query(await readFile(new URL('../server/migration.sql',import.meta.url),'utf8'));
await pool.query("INSERT INTO sw_csa.players(account_id,player_id,currency,user_id,email,phone,country) SELECT 'load-fixture','load_p_'||n,'ETB','load_user_'||n,'fixture@example.test','+251911000000','ET' FROM generate_series(1,20000) n");
const before=(await pool.query('SELECT sum(balance)::text total FROM sw_rebuild.wallets')).rows[0].total;
const child=fork(new URL('./load-server.mjs',import.meta.url),[],{env:{...process.env,CSA_LOCAL_LOAD_DB:database,CSA_LOCAL_LOAD_BASELINE:queued?'0':'1'},stdio:['ignore','inherit','inherit','ipc']});
const port=await new Promise((resolve,reject)=>{child.once('message',message=>resolve(message.port));child.once('error',reject);child.once('exit',code=>reject(Error('LOAD_SERVER_EXIT_'+code)));});
const agent=new http.Agent({keepAlive:true,maxSockets:connections}),latencies=[],httpLatencies=[],transportErrors={},counts={OK:0,ERROR:0,transport:0,mismatch:0},start=performance.now();
try{
 await Promise.all(Array.from({length:players},(_,i)=>(async()=>{
  // A documented 500 balance reads/second models one read per 40 seconds
  // across 20,000 active Players. It does not model their paid game rounds.
  if(paced)await new Promise(resolve=>setTimeout(resolve,Math.floor(i/50)*100));
  return new Promise(resolve=>{
  const began=performance.now(),n=i+1,body=JSON.stringify({type:'balance',player_id:'load_p_'+n,currency:'ETB'}),ts=String(Math.floor(Date.now()/1000)),signature=createHmac('sha256',secret).update(ts+'.'+body).digest('hex');
  let assignedAt=null;let finished=false;const finish=()=>{if(finished)return;finished=true;latencies.push(performance.now()-began);if(assignedAt!==null)httpLatencies.push(performance.now()-assignedAt);resolve();};
  const req=http.request({hostname:'127.0.0.1',port,path:'/api/csa/wallet',method:'POST',agent,headers:{'content-type':'application/json','content-length':Buffer.byteLength(body),'X-CSA-Key-Id':accountId,'X-CSA-Timestamp':ts,'X-CSA-Signature':signature}},res=>{
   let raw='';res.setEncoding('utf8');res.on('data',s=>{raw+=s});res.on('end',()=>{try{const data=JSON.parse(raw);if(data.status==='OK'){counts.OK++;if(data.balance!==10000+n)counts.mismatch++;}else counts.ERROR++;}catch{counts.transport++;}finish();});
  });req.on('socket',()=>{assignedAt=performance.now();});req.on('error',e=>{const code=/^[A-Z0-9_]{1,40}$/.test(e.code||'')?e.code:'unclassified';transportErrors[code]=(transportErrors[code]||0)+1;counts.transport++;finish();});req.setTimeout(12000,()=>req.destroy(Object.assign(Error('read timeout'),{code:'CLIENT_READ_TIMEOUT'})));req.end(body);
 });})()));
 const elapsedMs=performance.now()-start;latencies.sort((a,b)=>a-b);httpLatencies.sort((a,b)=>a-b);
 const after=(await pool.query('SELECT sum(balance)::text total FROM sw_rebuild.wallets')).rows[0].total;
 const journal=(await pool.query('SELECT (SELECT count(*)::int FROM sw_csa.transactions) journal,(SELECT count(*)::int FROM sw_rebuild.transfers) transfers,(SELECT count(*)::int FROM sw_rebuild.ledger) legs')).rows[0];
 assert.equal(after,before);assert.deepEqual(journal,{journal:0,transfers:0,legs:0});assert.equal(counts.mismatch,0);
 const diagnostics=await new Promise(resolve=>{child.once('message',message=>resolve(message.diagnostics));child.send('stats');});
 const report={scope:'actual Express + PostgreSQL canonical wallet balance component; isolated fixtures; load client and server in separate processes',profile:paced?'500 balance reads/second; one read per Player per 40 seconds':'20,000-request arrival burst',virtualPlayers:players,requests:players,maximumHttpConnections:connections,poolConnections:pool.options.max,balanceSnapshotConnections:snapshotPool?.options.max??0,readSnapshotsEnabled:snapshot,fairReadQueueEnabled:queued,elapsedMs:Math.round(elapsedMs),responses:counts,transportErrors,diagnostics,httpSocketLatencyMs:{p50:Math.round(httpLatencies[Math.floor(httpLatencies.length*.50)]),p95:Math.round(httpLatencies[Math.floor(httpLatencies.length*.95)]),p99:Math.round(httpLatencies[Math.floor(httpLatencies.length*.99)]),max:Math.round(httpLatencies.at(-1))},latencyIncludingLoadClientQueueMs:{p50:Math.round(latencies[Math.floor(players*.50)]),p95:Math.round(latencies[Math.floor(players*.95)]),p99:Math.round(latencies[Math.floor(players*.99)])},walletsUnchanged:true,ledgerMutations:0,productionRequests:0,fullPlatform20000ConcurrentGamesVerified:false,componentProfilePassed:counts.ERROR===0&&counts.transport===0};
 await writeFile(new URL(paced?'./wallet-load-paced-results.json':snapshot?(queued?'./burst-fixed-results.json':'./burst-baseline-results.json'):'./wallet-load-results.json',import.meta.url),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report,null,2));
}finally{agent.destroy();child.send('stop');await new Promise(resolve=>child.once('exit',resolve));await pool.end();await snapshotPool?.end();}
