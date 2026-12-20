// Exact provider wire contract against real HTTP and a disposable PostgreSQL
// database. Fixtures are confined to loopback; no production funds or accounts.
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,createHmac} from 'node:crypto';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {request as httpRequest} from 'node:http';
import pg from 'pg';
import {createCsaPostgresStore} from './postgres.mjs';
import {createCsaWalletHandler} from './handler.mjs';
import {createWalletExpressServer} from './express-server.mjs';
import {withBalanceSnapshots} from './balance-snapshot.mjs';
import {WALLET_WAIT_MS} from './wallet-window.mjs';
import {createCallbackQueue} from './callback-queue.mjs';
import {warmBalancePool} from './warm-balance-pool.mjs';
import {installDatabaseFaultIsolation} from './database-fault-isolation.mjs';
import {observeWalletReleases} from './wallet-lock-admission.mjs';

installDatabaseFaultIsolation(pg.Pool);

const url=process.env.CSA_QA_DATABASE_URL||'postgres://postgres:csa-local-test-only@127.0.0.1:55432/csa_qa';
if(!/^postgres:\/\/[^@]+@(?:127\.0\.0\.1|localhost):55432\/csa_qa$/.test(url))throw Error('LOCAL_DISPOSABLE_CALLBACK_DATABASE_REQUIRED');
const name='callback_contract_'+randomUUID().replaceAll('-','');
const admin=new pg.Pool({connectionString:url,max:2});
await admin.query('CREATE DATABASE '+name);
const isolated=new URL(url);isolated.pathname='/'+name;
const connectionString=isolated.href;
const original=new pg.Pool({connectionString,max:2}),reads=new pg.Pool({connectionString,max:16}),movements=new pg.Pool({connectionString,max:16});
// Use the same release notifications as node-host for the shared house row.
observeWalletReleases(movements);
const fixture=new pg.Pool({connectionString,max:2});
const env={DATABASE_URL:connectionString,CSA_KEY_ID:'callback-fixture',CSA_SECRET:'local-callback-contract-only'};
const errors=[],store=createCsaPostgresStore({pool:original,accountId:env.CSA_KEY_ID});
const handler=createCsaWalletHandler({store,keyId:env.CSA_KEY_ID,secret:env.CSA_SECRET,origin:'https://fixture.invalid',onError:e=>errors.push(e.code)});
const queue=createCallbackQueue({concurrency:16}),movementQueue=createCallbackQueue({concurrency:16});
let originalCalls=0;
const app=withBalanceSnapshots({fetch:async request=>{originalCalls++;return await handler.handle(request)||new Response('retained');}},
  {pool:reads,env,queue,movementPool:movements,movementQueue,walletLockAdmission:true});
const server=createWalletExpressServer(app,env);
// Match node-host's existing warmed pools and 8192 socket backlog. Keep the
// same cold HTTP burst, measuring responses beyond eight seconds.
await Promise.all([reads,movements].map(warmBalancePool));
await new Promise(resolve=>server.listen(0,'127.0.0.1',8192,resolve));
const endpoint=new URL('http://127.0.0.1:'+server.address().port+'/api/csa/wallet');
const latencies=[],evidence=[];

function message(type,extra={}) {return {type,player_id:'p-1042',currency:'ETB',timestamp:1765470000,
  ...(type==='balance'?{}:{transaction_id:randomUUID(),amount:2000,reason:type==='debit'?'bet':'win',rollback:false,round_id:'r-555',game_id:'fixture-game'}),...extra};}
async function send(payload,{invalidSignature=false,raw}={}) {
  const body=raw??JSON.stringify(payload),at=performance.now(),ts=String(Math.floor(Date.now()/1000));
  const result=await new Promise((resolve,reject)=>{
    const req=httpRequest(endpoint,{method:'POST',agent:false,headers:{'content-type':'application/json','content-length':Buffer.byteLength(body),
      'x-csa-key-id':env.CSA_KEY_ID,'x-csa-timestamp':ts,
      'x-csa-signature':invalidSignature?'0'.repeat(64):createHmac('sha256',env.CSA_SECRET).update(ts+'.'+body).digest('hex')}},res=>{
        let text='';res.setEncoding('utf8');res.on('data',chunk=>{text+=chunk;});
        res.on('end',()=>{try{resolve({status:res.statusCode,body:JSON.parse(text)});}catch(error){reject(error);}});
      });
    req.on('error',reject);req.setTimeout(WALLET_WAIT_MS,()=>req.destroy(Error('CALLBACK_EXCEEDED_ONE_HOUR')));req.end(body);
  });
  latencies.push(performance.now()-at);assert.equal(result.status,200);return result.body;
}
async function addPlayer(user,provider,balance=100000) {
  await fixture.query("INSERT INTO sw_rebuild.users(id,role,status)VALUES($1,'player','active')",[user]);
  await fixture.query('INSERT INTO sw_rebuild.wallets(id,balance)VALUES($1,$2)',[user,balance]);
  await fixture.query("INSERT INTO sw_csa.players(account_id,player_id,currency,user_id,email,phone)VALUES($1,$2,'ETB',$3,'fixture@example.test','+251911000000')",[env.CSA_KEY_ID,provider,user]);
}
try {
  await fixture.query(await readFile(new URL('./schema.sql',import.meta.url),'utf8'));
  await fixture.query("INSERT INTO sw_rebuild.users(id,role,status)VALUES('house','system','active');INSERT INTO sw_rebuild.wallets(id,balance)VALUES('house',1000000000)");
  await addPlayer('player','p-1042');
  await test('exact losing and winning wire format, integer minor units and current-balance replays',async()=>{
    assert.deepEqual(await send(message('balance')),{status:'OK',balance:100000});
    const bet=message('debit',{transaction_id:'csa_aaa1'});
    assert.deepEqual(await send(bet),{status:'OK',balance:98000});
    assert.deepEqual(await send({...bet,timestamp:1765470001}),{status:'OK',balance:98000});
    const win=message('credit',{transaction_id:'csa_aaa2',amount:5000});
    assert.deepEqual(await send(win),{status:'OK',balance:103000});
    assert.deepEqual(await send(bet),{status:'OK',balance:103000});
    assert.deepEqual(await send(win),{status:'OK',balance:103000});
    assert.deepEqual(await send(message('balance')),{status:'OK',balance:103000});
    assert.equal((await fixture.query('SELECT count(*)::int n FROM sw_rebuild.transfers')).rows[0].n,2);
  });
  await test('insufficient funds is HTTP200 with the actual balance; free-spin and jackpot credits need no debit',async()=>{
    await addPlayer('low','low',1500);await addPlayer('bonus','bonus');
    const bet=message('debit',{player_id:'low'});
    assert.deepEqual(await send(bet),{status:'INSUFFICIENT_FUNDS',balance:1500});
    assert.deepEqual(await send(bet),{status:'INSUFFICIENT_FUNDS',balance:1500});
    for(const reason of ['free_spins','jackpot']) {
      const credit=message('credit',{player_id:'bonus',amount:5000,reason,round_id:reason});
      const expected=reason==='free_spins'?105000:110000;
      assert.deepEqual(await send(credit),{status:'OK',balance:expected});
      assert.deepEqual(await send(credit),{status:'OK',balance:expected});
    }
  });
  await test('only actual invalid or unauthorized requests fail, without changing balances',async()=>{
    const before=(await fixture.query('SELECT count(*)::int n FROM sw_rebuild.transfers')).rows[0].n;
    assert.deepEqual(await send(message('balance',{player_id:'missing'})),{status:'ERROR'});
    await addPlayer('blocked','blocked');await fixture.query("UPDATE sw_rebuild.users SET status='blocked' WHERE id='blocked'");
    assert.deepEqual(await send(message('balance',{player_id:'blocked'})),{status:'ERROR'});
    assert.deepEqual(await send(message('credit',{player_id:'blocked'})),{status:'ERROR'});
    assert.deepEqual(await send(message('credit'),{invalidSignature:true}),{status:'ERROR'});
    assert.deepEqual(await send(message('debit',{amount:20.5})),{status:'ERROR'});
    assert.deepEqual(await send(message('debit',{currency:'USD'})),{status:'ERROR'});
    assert.deepEqual(await send(message('debit',{transaction_id:'csa_aaa1',amount:2001})),{status:'ERROR'});
    assert.equal((await fixture.query('SELECT count(*)::int n FROM sw_rebuild.transfers')).rows[0].n,before);
  });
  await test('160 queued movements for a blocked wallet do not reject busy or stall another Player',async()=>{
    await addPlayer('held','held');await addPlayer('other','other');
    const locker=await fixture.connect();await locker.query('BEGIN');
    await locker.query("SELECT id FROM sw_rebuild.wallets WHERE id='held' FOR UPDATE");
    const held=Array.from({length:160},(_,n)=>send(message('debit',{player_id:'held',transaction_id:'held-'+n,amount:100})));
    let timer;
    try {
      timer=setTimeout(()=>{void locker.query('ROLLBACK');},350);
      const start=performance.now();
      assert.deepEqual(await send(message('debit',{player_id:'other',amount:100})),{status:'OK',balance:99900});
      const otherMs=Math.round(performance.now()-start);
      assert(otherMs<1000,'another Player must progress independently, took '+otherMs+' ms');
      const replies=await Promise.all(held);assert(replies.every(r=>r.status==='OK'));
      assert.equal((await fixture.query("SELECT balance::text FROM sw_rebuild.wallets WHERE id='held'")).rows[0].balance,'84000');
      evidence.push({blockedPlayerDeliveries:160,otherPlayerMs:otherMs,allAccepted:true});
    } finally {clearTimeout(timer);await locker.query('ROLLBACK');locker.release();await Promise.allSettled(held);}
  });
  await test('freshly signed retries with changed delivery timestamps share only the pending movement',async()=>{
    await addPlayer('retry','retry');const locker=await fixture.connect();
    await locker.query('BEGIN');await locker.query("SELECT id FROM sw_rebuild.wallets WHERE id='retry' FOR UPDATE");
    const start=originalCalls,bet=message('debit',{player_id:'retry',transaction_id:'retry-with-new-time'});
    const work=Array.from({length:32},(_,n)=>send({...bet,timestamp:1765470000+n}));
    let timer;
    try {
      timer=setTimeout(()=>{void locker.query('ROLLBACK');},180);
      assert((await Promise.all(work)).every(r=>r.status==='OK'&&r.balance===98000));
      assert.equal(originalCalls-start,1,'each proof is checked, but pending identical money work runs once');
      await send(message('credit',{player_id:'retry',amount:5000}));
      assert.deepEqual(await send(bet),{status:'OK',balance:103000});
      assert.deepEqual(await send({...bet,amount:2001}),{status:'ERROR'});
    } finally {clearTimeout(timer);await locker.query('ROLLBACK');locker.release();await Promise.allSettled(work);}
  });
  await test('mixed callbacks from 1000 Players preserve once-only transfers, current balances and double-entry totals',async()=>{
    await fixture.query("INSERT INTO sw_rebuild.users(id,role,status) SELECT 'burst-user-'||n,'player','active' FROM generate_series(1,1000)n");
    await fixture.query("INSERT INTO sw_rebuild.wallets(id,balance) SELECT 'burst-user-'||n,100000 FROM generate_series(1,1000)n");
    await fixture.query("INSERT INTO sw_csa.players(account_id,player_id,currency,user_id,email,phone) SELECT $1,'burst-'||n,'ETB','burst-user-'||n,'fixture@example.test','+251911000000' FROM generate_series(1,1000)n",[env.CSA_KEY_ID]);
    const start=performance.now(),sampleStart=latencies.length;
    const results=await Promise.allSettled(Array.from({length:1000},async(_,n)=>{
      const player_id='burst-'+(n+1),bet=message('debit',{player_id,transaction_id:'burst-bet-'+n}),win=message('credit',{player_id,transaction_id:'burst-win-'+n,amount:5000});
      const debits=await Promise.all([send(bet),send({...bet,timestamp:1765470002})]);
      assert(debits.every(r=>r.status==='OK'&&r.balance===98000),JSON.stringify({debits,errors:errors.slice(-8)}));
      assert.deepEqual(await send(win),{status:'OK',balance:103000});
      assert.deepEqual(await send(bet),{status:'OK',balance:103000});
      assert.deepEqual(await send(message('balance',{player_id})),{status:'OK',balance:103000});
    }));
    assert(results.every(r=>r.status==='fulfilled'),JSON.stringify(results.filter(r=>r.status==='rejected').slice(0,3).map(r=>r.reason?.message)));
    const samples=latencies.slice(sampleStart).sort((a,b)=>a-b),max=Math.ceil(samples.at(-1));
    // Keep the legacy 8s latency measurement separate from the user's
    // one-hour request window. Every signed callback still has to settle.
    const overEightSeconds=samples.filter(ms=>ms>=8000).length;
    assert.equal(WALLET_WAIT_MS,3600000);
    assert(max<WALLET_WAIT_MS);
    assert.deepEqual((await fixture.query("SELECT count(*)::int n,min(balance)::text min,max(balance)::text max FROM sw_rebuild.wallets WHERE id LIKE 'burst-user-%'")).rows[0],{n:1000,min:'103000',max:'103000'});
    assert.equal((await fixture.query("SELECT count(*)::int n FROM sw_csa.transactions WHERE player_id LIKE 'burst-%'")).rows[0].n,2000);
    assert.equal((await fixture.query('SELECT sum(delta)::text net FROM sw_rebuild.ledger')).rows[0].net,'0');
    assert.equal((await fixture.query('SELECT count(*)::int n FROM (SELECT transfer_id FROM sw_rebuild.ledger GROUP BY transfer_id HAVING count(*)<>2 OR sum(delta)<>0)bad')).rows[0].n,0);
    evidence.push({players:1000,httpCallbacks:samples.length,overEightSeconds,p99Ms:Math.ceil(samples[Math.floor(samples.length*.99)]),maxMs:max,totalElapsedMs:Math.round(performance.now()-start),allResponsesHttp200:true,ledgerNet:'0'});
  });
  await test('raw signatures and unrelated routes remain intact',async()=>{
    const raw=' {"type":"balance", "player_id":"p-1042", "currency":"ETB"}\n';
    assert.deepEqual(await send(null,{raw}),{status:'OK',balance:103000});
    assert.equal(await(await app.fetch(new Request('https://fixture.invalid/retained'))).text(),'retained');
    assert.equal(queue.stats().rejected,0);assert.equal(movementQueue.stats().rejected,0);
    assert(!errors.some(code=>/QUEUE|POOL_BUSY|55P03|40P01/.test(code)));
  });
  await mkdir(new URL('./evidence/',import.meta.url),{recursive:true});
  const report={scope:'isolated PostgreSQL + real Express HTTP; existing financial handler',evidence,productionFinancialWrites:0,
    privateProductionRuntimeLoadTested:false,arbitraryTrafficLatencyGuaranteed:false,queue:movementQueue.stats()};
  await writeFile(new URL('./evidence/callback-contract-20261211.json',import.meta.url),JSON.stringify(report,null,2)+'\n');
  console.info(JSON.stringify(report));
} finally {
  await new Promise(resolve=>server.close(resolve));
  await Promise.all([original.end(),reads.end(),movements.end(),fixture.end()]);
  await admin.query('DROP DATABASE '+name);await admin.end();
}
