// Deliberate disposable component stress test, never a production load runner.
// 20,000 virtual Players; at most 4,000 HTTP connections are in flight.
import http from 'node:http';import assert from 'node:assert/strict';
import {createRequire} from 'node:module';import {createHmac} from 'node:crypto';
import {performance} from 'node:perf_hooks';import {readFile,writeFile} from 'node:fs/promises';
import {createCsaWalletHandler} from '../server/handler.mjs';
import {createCsaPostgresStore} from '../server/postgres.mjs';
import {createWalletExpressServer} from '../server/express-server.mjs';
import {withBalanceSnapshots} from '../server/balance-snapshot.mjs';
const {Pool,Client}=createRequire(new URL('../server/package.json',import.meta.url))('pg');
const snapshot=process.argv.includes('--snapshot'),paced=process.argv.includes('--paced'),database=paced?'csa_load_paced_qa':snapshot?'csa_load_snapshot_qa':'csa_load_qa';
const connectionString='postgres://postgres@127.0.0.1:55432/'+database;
const admin=new Client({connectionString:'postgres://postgres@127.0.0.1:55432/postgres'});
await admin.connect();
if((await admin.query('SELECT 1 FROM pg_database WHERE datname=$1',[database])).rowCount)throw Error('Use a fresh disposable load database; this runner never resets an existing database');
await admin.query('CREATE DATABASE '+database);await admin.end();
const pool=new Pool({connectionString,max:6,connectionTimeoutMillis:2000,idleTimeoutMillis:10000});
const snapshotPool=snapshot?new Pool({connectionString,max:8,connectionTimeoutMillis:1000,idleTimeoutMillis:10000}):null;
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
const store=createCsaPostgresStore({pool,accountId}),handler=createCsaWalletHandler({store,keyId:accountId,secret,origin:'https://fixture.invalid'});
const original={fetch:async request=>await handler.handle(request)||new Response(null,{status:404})};
const application=snapshot?withBalanceSnapshots(original,{pool:snapshotPool,env:{DATABASE_URL:connectionString,CSA_KEY_ID:accountId,CSA_SECRET:secret}}):original;
const server=createWalletExpressServer(application);
await new Promise(resolve=>server.listen({port:0,host:'127.0.0.1',backlog:snapshot?8192:511},resolve));
const agent=new http.Agent({keepAlive:true,maxSockets:connections}),latencies=[],counts={OK:0,ERROR:0,transport:0,mismatch:0},start=performance.now();
try{
 await Promise.all(Array.from({length:players},(_,i)=>(async()=>{
  // A documented 500 balance reads/second models one read per 40 seconds
  // across 20,000 active Players. It does not model their paid game rounds.
  if(paced)await new Promise(resolve=>setTimeout(resolve,Math.floor(i/50)*100));
  return new Promise(resolve=>{
  const began=performance.now(),n=i+1,body=JSON.stringify({type:'balance',player_id:'load_p_'+n,currency:'ETB'}),ts=String(Math.floor(Date.now()/1000)),signature=createHmac('sha256',secret).update(ts+'.'+body).digest('hex');
  let finished=false;const finish=()=>{if(finished)return;finished=true;latencies.push(performance.now()-began);resolve();};
  const req=http.request({hostname:'127.0.0.1',port:server.address().port,path:'/api/csa/wallet',method:'POST',agent,headers:{'content-type':'application/json','content-length':Buffer.byteLength(body),'X-CSA-Key-Id':accountId,'X-CSA-Timestamp':ts,'X-CSA-Signature':signature}},res=>{
   let raw='';res.setEncoding('utf8');res.on('data',s=>{raw+=s});res.on('end',()=>{try{const data=JSON.parse(raw);if(data.status==='OK'){counts.OK++;if(data.balance!==10000+n)counts.mismatch++;}else counts.ERROR++;}catch{counts.transport++;}finish();});
  });req.on('error',()=>{counts.transport++;finish();});req.setTimeout(12000,()=>req.destroy());req.end(body);
 });})()));
 const elapsedMs=performance.now()-start;latencies.sort((a,b)=>a-b);
 const after=(await pool.query('SELECT sum(balance)::text total FROM sw_rebuild.wallets')).rows[0].total;
 const journal=(await pool.query('SELECT (SELECT count(*)::int FROM sw_csa.transactions) journal,(SELECT count(*)::int FROM sw_rebuild.transfers) transfers,(SELECT count(*)::int FROM sw_rebuild.ledger) legs')).rows[0];
 assert.equal(after,before);assert.deepEqual(journal,{journal:0,transfers:0,legs:0});assert.equal(counts.mismatch,0);
 const report={scope:'actual Express + PostgreSQL canonical wallet balance component; isolated synthetic fixtures',profile:paced?'500 balance reads/second; one read per Player per 40 seconds':'20,000-request arrival burst',virtualPlayers:players,requests:players,maximumHttpConnections:connections,poolConnections:6,balanceSnapshotConnections:snapshot?8:0,readSnapshotsEnabled:snapshot,elapsedMs:Math.round(elapsedMs),responses:counts,latencyMs:{p50:Math.round(latencies[Math.floor(players*.50)]),p95:Math.round(latencies[Math.floor(players*.95)]),p99:Math.round(latencies[Math.floor(players*.99)])},walletsUnchanged:true,ledgerMutations:0,productionRequests:0,fullPlatform20000ConcurrentGamesVerified:false,componentProfilePassed:counts.ERROR===0&&counts.transport===0};
 await writeFile(new URL(paced?'./wallet-load-paced-results.json':snapshot?'./wallet-load-snapshot-results.json':'./wallet-load-results.json',import.meta.url),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report,null,2));
}finally{agent.destroy();await new Promise(resolve=>server.close(resolve));await pool.end();await snapshotPool?.end();}
