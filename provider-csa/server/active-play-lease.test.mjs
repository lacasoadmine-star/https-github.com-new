import test from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import {createHash} from 'node:crypto';
import {RENEW_STAKE_SQL,ACTIVE_PLAY_FUNCTION_SQL,ACTIVE_PLAY_LEASE_SQL} from './active-play-lease.mjs';
import {createCallbackAffinity,createPlaySessionAdmission,withActivePlayRenewal} from './play-session-scope.mjs';
import {createFairBalanceQueue} from './fair-balance-queue.mjs';
const connectionString=process.env.CSA_QA_DATABASE_URL||'postgres://postgres:csa-local-test-only@127.0.0.1:55432/csa_qa';
if(!/^postgres:\/\/[^@]+@(?:127\.0\.0\.1|localhost):55432\/csa_qa$/.test(connectionString))throw Error('LOCAL_DISPOSABLE_CSA_DATABASE_REQUIRED');
const pool=new pg.Pool({connectionString,max:2}),hash='a'.repeat(64);
const scopedSql=source=>source.replaceAll('sw_csa','qa_csa_lease').replaceAll('sw_rebuild','qa_native_lease');
const sql=scopedSql(ACTIVE_PLAY_LEASE_SQL);
async function reset(){
 await pool.query(`DROP SCHEMA IF EXISTS qa_csa_lease CASCADE;DROP SCHEMA IF EXISTS qa_native_lease CASCADE;
 CREATE SCHEMA qa_csa_lease;CREATE SCHEMA qa_native_lease;
 CREATE TABLE qa_native_lease.users(id text PRIMARY KEY,role text,status text);
 CREATE TABLE qa_native_lease.sessions(token text PRIMARY KEY,user_id text,expires bigint);
 CREATE TABLE qa_native_lease.wallets(id text PRIMARY KEY,balance bigint);
 CREATE TABLE qa_csa_lease.play_sessions(id text PRIMARY KEY,user_id text,auth_hash text,currency text,state text,expires bigint,provider_player_id text,game_id text);
 INSERT INTO qa_native_lease.users VALUES('player','player','active'),('other','player','active');
 INSERT INTO qa_native_lease.wallets VALUES('player',1234500),('other',10000);`);
 await pool.query('INSERT INTO qa_native_lease.sessions VALUES($1,$2,$3)',[hash,'player',Date.now()+24*3600000]);
}
async function add(id,state='active',remaining=90000,extra={}){
 await pool.query("INSERT INTO qa_csa_lease.play_sessions VALUES($1,$2,$3,'ETB',$4,$5,'nw_s_fixture','58069')",[id,extra.user||'player',extra.hash||hash,state,Date.now()+remaining]);
}
async function loginBound(r){
 assert.equal(r.expires,await nativeExpiry());
}
const nativeExpiry=async ()=>(await pool.query('SELECT expires FROM qa_native_lease.sessions')).rows[0].expires;
const row=async id=>(await pool.query('SELECT *,expires-floor(extract(epoch from clock_timestamp())*1000) remaining FROM qa_csa_lease.play_sessions WHERE id=$1',[id])).rows[0];
await test('active Play lease: actual isolated PostgreSQL trigger and canonical login continuity',async t=>{
 try{
  await t.test('existing valid Play follows its canonical login; pending, ended and expired rows remain exact',async()=>{
   await reset();await add('live');await add('pending','pending');await add('ended','ended');await add('expired','active',-1000);
   const before=(await pool.query('SELECT * FROM qa_csa_lease.play_sessions ORDER BY id')).rows;
   await pool.query(sql);
   const live=await row('live');
   await loginBound(live);
   for(const id of ['pending','ended','expired']){const actual=await row(id);delete actual.remaining;assert.deepEqual(actual,before.find(r=>r.id===id));}
   const original=before.find(r=>r.id==='live');delete original.expires;const preserved={...live};delete preserved.expires;delete preserved.remaining;assert.deepEqual(preserved,original);
   assert.deepEqual((await pool.query('SELECT * FROM qa_native_lease.wallets ORDER BY id')).rows,[{id:'other',balance:'10000'},{id:'player',balance:'1234500'}]);
  });
  await t.test('each game follows its own canonical login independently after the function upgrade',async()=>{
   await reset();
   const old=sql.replace('NEW.expires := canonical_expires;','NEW.expires := least(canonical_expires,at_ms+3600000);');
   await pool.query(old);
   await add('first');await add('second');
   await pool.query("UPDATE qa_csa_lease.play_sessions SET game_id='other-title' WHERE id='second'");
   const firstBefore=await row('first');
   const prior=await row('second');
   assert(Number(prior.expires)<Number(await nativeExpiry()));
   await pool.query(scopedSql(ACTIVE_PLAY_FUNCTION_SQL));
   assert.equal((await row('first')).expires,firstBefore.expires);
   assert.equal((await row('second')).expires,prior.expires);
   await pool.query('UPDATE qa_csa_lease.play_sessions SET expires=$1 WHERE id=$2',[Date.now()+60000,'first']);
   const first=await row('first');
   await loginBound(first);assert.equal(first.auth_hash,hash);
   assert.equal((await row('second')).expires,prior.expires);
   await pool.query('UPDATE qa_csa_lease.play_sessions SET expires=$1 WHERE id=$2',[Date.now()+60000,'second']);
   const second=await row('second');
   await loginBound(second);assert.equal(second.auth_hash,hash);assert.equal(second.game_id,'other-title');
   assert.equal((await row('first')).expires,first.expires);
  });
  await t.test('activation and a late heartbeat extend the same existing grant without creating any wallet or identity',async()=>{
   await reset();await pool.query(sql);await add('same','pending');
   await pool.query("UPDATE qa_csa_lease.play_sessions SET state='active',expires=$1 WHERE id='same'",[Date.now()+90000]);
   await loginBound(await row('same'));
   await pool.query("UPDATE qa_csa_lease.play_sessions SET expires=$1 WHERE id='same'",[Date.now()+90000]);
   await loginBound(await row('same'));
   assert.equal((await pool.query('SELECT count(*)::int n FROM qa_csa_lease.play_sessions')).rows[0].n,1);
   assert.equal((await pool.query('SELECT count(*)::int n FROM qa_native_lease.wallets')).rows[0].n,2);
  });
  await t.test('raw and hashed login tokens both follow the canonical login',async()=>{
   const raw='c'.repeat(64),authHash=createHash('sha256').update(raw).digest('hex');
   await reset();await pool.query('DELETE FROM qa_native_lease.sessions');
   const until=Date.now()+24*3600000;await pool.query('INSERT INTO qa_native_lease.sessions VALUES($1,$2,$3)',[raw,'player',until]);
   await add('raw-existing','active',90000,{hash:authHash});await add('raw-ended','ended',90000,{hash:authHash});await add('raw-expired','active',-1000,{hash:authHash});
   await pool.query(sql);await loginBound(await row('raw-existing'));
   assert.equal((await row('raw-ended')).state,'ended');assert(Number((await row('raw-ended')).remaining)<100000);assert(Number((await row('raw-expired')).remaining)<0);
   await add('raw-new','pending',90000,{hash:authHash});await pool.query("UPDATE qa_csa_lease.play_sessions SET state='active',expires=$1 WHERE id='raw-new'",[Date.now()+60000]);
   await loginBound(await row('raw-new'));
   const shortened=Date.now()+20*60000;
   await pool.query('UPDATE qa_native_lease.sessions SET expires=$1',[shortened]);await pool.query("UPDATE qa_csa_lease.play_sessions SET expires=$1 WHERE id='raw-new'",[Date.now()+60000]);
   assert.equal((await row('raw-new')).expires,String(shortened));
   await pool.query('DELETE FROM qa_native_lease.sessions');await add('raw-revoked','active',90000,{hash:authHash});assert(Number((await row('raw-revoked')).remaining)<100000);
  });
  await t.test('explicit end is retained and reinstallation never reopens it or revives an expired grant',async()=>{
   await reset();await pool.query(sql);await add('same');await pool.query("UPDATE qa_csa_lease.play_sessions SET state='ended',expires=0 WHERE id='same'");
   await add('expired','active',-1000);const before=(await pool.query('SELECT * FROM qa_csa_lease.play_sessions ORDER BY id')).rows;
   await pool.query(sql);assert.deepEqual((await pool.query('SELECT * FROM qa_csa_lease.play_sessions ORDER BY id')).rows,before);
  });
  await t.test('foreign session, wrong Player, blocked account and revoked native login cannot receive an extended lease',async()=>{
   for(const scenario of ['hash','wrong-player','blocked','revoked']){
    await reset();await pool.query(sql);
    if(scenario==='blocked')await pool.query("UPDATE qa_native_lease.users SET status='blocked' WHERE id='player'");
    if(scenario==='revoked')await pool.query('DELETE FROM qa_native_lease.sessions');
    await add(scenario,'active',90000,scenario==='hash'?{hash:'b'.repeat(64)}:scenario==='wrong-player'?{user:'other'}:{});
    assert(Number((await row(scenario)).remaining)<100000);
   }
  });
  await t.test('a Play lease cannot be extended beyond the existing canonical login expiry',async()=>{
   await reset();await pool.query(sql);const until=Date.now()+20*60000;
   await pool.query('UPDATE qa_native_lease.sessions SET expires=$1',[until]);await add('bounded');assert.equal((await row('bounded')).expires,String(until));
  });
  await t.test('live heartbeat renews only its original authorized ETB grant; callback affinity resolves the canonical player',async()=>{
   await reset();
   await pool.query(`ALTER TABLE qa_csa_lease.play_sessions ALTER COLUMN id TYPE uuid USING id::uuid;
    ALTER TABLE qa_csa_lease.play_sessions ADD COLUMN account_id text NOT NULL, ADD COLUMN player_id text NOT NULL,
    ADD UNIQUE(provider_player_id)`);
   const at=Date.now(),near=at+30000,nativeExpiry=at+45*60000;
   const signedIn='c'.repeat(64),gameHash=createHash('sha256').update(signedIn).digest('hex');
   await pool.query('INSERT INTO qa_native_lease.sessions VALUES($1,$2,$3)',[signedIn,'player',nativeExpiry]);
   const stableId='zplay_'+'a'.repeat(48),otherId='zplay_'+'b'.repeat(48);
   const fixtures=[
    ['live','player','active',near,'fixture'],
    ['ended','player','ended',near,'fixture'],
    ['expired','player','active',at-1,'fixture'],
    ['pending','player','pending',near,'fixture'],
    ['other','other','active',near,'fixture'],
    ['foreign','player','active',near,'other-account'],
    ['locked','player','active',near,'fixture'],
   ];
   const id=(index)=>'1f000000-0000-4000-a000-'+String(index+1).padStart(12,'0');
   for(const [index,[provider,user,state,expires,account]] of fixtures.entries()){
    await pool.query("INSERT INTO qa_csa_lease.play_sessions VALUES($1,$2,$3,'ETB',$4,$5,$6,'58069',$7,$8)",
      [id(index),user,gameHash,state,expires,provider,account,user==='player'?stableId:otherId]);
   }
   const scopedPool={query:config=>pool.query({...config,text:config.text.replaceAll('sw_csa','qa_csa_lease').replaceAll('sw_rebuild','qa_native_lease')})};
   const resolve=createCallbackAffinity({pool:scopedPool,accountId:'fixture',now:()=>at});
   assert.deepEqual(await Promise.all(['live','ended','other','foreign','missing',stableId].map(resolve)),[
    {key:stableId,ended:false},{key:stableId,ended:true},{key:otherId,ended:false},null,null,{key:stableId,ended:false},
   ]);
   let accepted=true;
   const wrapped=withActivePlayRenewal(async request=>{
    await request.json();
    return Response.json(accepted?{active:true,expires:near}:{error:'ACTIVE_PLAYER_SESSION_REQUIRED'},
      {status:accepted?200:403,headers:{'cache-control':'private, no-store'}});
   },{pool:scopedPool,accountId:'fixture',now:()=>at,log:()=>{}});
   function call(index,token=signedIn,action='heartbeat'){
    return wrapped(new Request('https://fixture.invalid/api/csa/play-session',{method:'POST',
      headers:{'content-type':'application/json',cookie:'sw_session='+token},
      body:JSON.stringify({action,id:id(index)})}));
   }
   const renewed=await call(0);
   assert.equal(renewed.headers.get('cache-control'),'private, no-store');
   assert.deepEqual(await renewed.json(),{active:true,expires:nativeExpiry});
   assert.equal((await row(id(0))).expires,String(nativeExpiry));
   for(const index of [1,2,3,4,5]){
    assert.deepEqual(await (await call(index)).json(),{active:true,expires:near});
    assert.equal((await row(id(index))).expires,String(fixtures[index][3]));
   }
   assert.deepEqual(await (await call(6,'b'.repeat(64))).json(),{active:true,expires:near});
   assert.deepEqual(await (await call(6,signedIn,'end')).json(),{active:true,expires:near});
   accepted=false;
   assert.equal((await call(6)).status,403);
   accepted=true;
   const locker=await pool.connect();
   try{
    await locker.query('BEGIN');
    await locker.query('SELECT id FROM qa_csa_lease.play_sessions WHERE id=$1 FOR UPDATE',[id(6)]);
    assert.deepEqual(await (await call(6)).json(),{active:true,expires:near});
   }finally{await locker.query('ROLLBACK');locker.release();}
   assert.equal((await row(id(6))).expires,String(near));
   await pool.query(`CREATE TABLE qa_csa_lease.transactions AS
    SELECT id play_session_id,account_id,user_id,game_id,player_id,currency,'bet'::text transaction_id,
    now() created_at,'debit'::text movement_type,'OK'::text result_status,false rollback,1 amount_minor
    FROM qa_csa_lease.play_sessions WHERE provider_player_id IN ('locked','ended','expired','other')`);
   const stake=(game='58069')=>pool.query(scopedSql(RENEW_STAKE_SQL),['fixture','bet',stableId,game]);
   assert.equal((await stake('wrong')).rowCount,0);
   assert.equal((await stake()).rowCount,1);
   assert.equal((await row(id(6))).expires,String(nativeExpiry));
   assert.equal((await stake()).rowCount,0);
   assert.equal((await row(id(1))).state,'ended');
   assert.equal((await row(id(2))).expires,String(at-1));

   assert.deepEqual((await pool.query('SELECT * FROM qa_native_lease.wallets ORDER BY id')).rows,
    [{id:'other',balance:'10000'},{id:'player',balance:'1234500'}]);
  });
  await t.test('a saturated launch pool leaves existing Play and the original authorization independent',async()=>{
   const launchPool=new pg.Pool({connectionString,max:1,application_name:'fixture_play_launch'});
   const activePool=new pg.Pool({connectionString,max:1,application_name:'fixture_play_active'});
   const launchQueue=createFairBalanceQueue({concurrency:1,maxPendingPerPlayer:1,maxWaitMs:1000});
   const activeQueue=createFairBalanceQueue({concurrency:1});
   const refused=[],calls=[];
   const admit=createPlaySessionAdmission({launch:{pool:launchPool,queue:launchQueue},active:{pool:activePool,queue:activeQueue},
    connectionString,rejected:action=>refused.push(action)});
   let releaseLaunch,launchStarted;
   const held=new Promise(resolve=>{releaseLaunch=resolve;}),started=new Promise(resolve=>{launchStarted=resolve;});
   const handler=withActivePlayRenewal(async request=>{
    const body=await request.json(),client=await pool.connect();
    try{
     const original=(await client.query("SELECT current_setting('application_name') AS name")).rows[0].name;
     calls.push({action:body.action,application:original});
     if(!request.headers.get('cookie'))return Response.json({error:'PLAYER_LOGIN_REQUIRED'},{status:401});
     if(body.action==='create'){launchStarted();await held;}
     return Response.json({ok:true});
    }finally{client.release();}
   },{pool,accountId:'fixture',admit});
   function request(action,cookie){
    return new Request('https://fixture.invalid/api/csa/play-session',{method:'POST',headers:{
     'content-type':'application/json',...(cookie?{cookie:'sw_session='+cookie}:{}),
    },body:JSON.stringify({action})});
   }
   const first=handler(request('create',hash));
   let queued;
   try{
    await started;
    queued=handler(request('open',hash));
    while(launchQueue.stats().pending!==1)await new Promise(resolve=>setImmediate(resolve));
    assert.equal((await handler(request('open',hash))).status,503);
    assert.equal((await handler(request('heartbeat','b'.repeat(64)))).status,200);
    assert.equal((await handler(request('open'))).status,401);
    assert.deepEqual(refused,['open']);
    assert.deepEqual(calls,[
     {action:'create',application:'fixture_play_launch'},
     {action:'heartbeat',application:'fixture_play_active'},
     {action:'open',application:''},
    ]);
   }finally{releaseLaunch();await Promise.allSettled([first,queued]);await Promise.all([launchPool.end(),activePool.end()]);}
   assert.equal((await queued).status,200);
   assert.deepEqual(calls.at(-1),{action:'open',application:'fixture_play_launch'});
  });
 }finally{await pool.query('DROP SCHEMA IF EXISTS qa_csa_lease CASCADE;DROP SCHEMA IF EXISTS qa_native_lease CASCADE');await pool.end();}
});

test('payout policies only gate new launches, preserving open and active sessions',async()=>{
 const original=async()=>Response.json({ok:true});
 const handle=withActivePlayRenewal(original,{blocked:game=>game==='limited'});
 const request=(action,game_id)=>new Request('https://test/api/csa/play-session',{
  method:'POST',headers:{cookie:'sw_session='+hash,'content-type':'application/json'},body:JSON.stringify({action,game_id})});
 assert.equal((await handle(request('create','limited'))).status,409);
 assert.equal((await handle(request('create','allowed'))).status,200);
 for(const action of ['open','heartbeat','end'])assert.equal((await handle(request(action,'limited'))).status,200);
});
