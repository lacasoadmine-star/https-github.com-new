// Explicit opt-in only: creates and drops its own random localhost database.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {randomBytes,randomUUID} from 'node:crypto';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {execFileSync} from 'node:child_process';
import {setTimeout as delay} from 'node:timers/promises';
import {createM40Binding} from '../binding.mjs';
import {MODEL,IDENTITY,GAME_ID,sha,cash,fail,roundFromStops} from '../model.mjs';
import {bindCurrentHostCallbacks} from './current-host-callbacks.mjs';
const code=value=>error=>error.code===value;

export async function createDisposablePgM40({adminUrl,nodeModules,deterministic=false,origin='https://m40-isolated.invalid',resumeFixture=null}={}){
  assert.equal(process.env.M40_TEST_CREATE_DATABASE,'disposable-database-only');
  const address=new URL(adminUrl??process.env.M40_TEST_DATABASE_URL??'');
  assert.ok(['postgres:','postgresql:'].includes(address.protocol));assert.equal(address.hostname,'127.0.0.1');
  assert.equal(address.pathname,'/postgres');assert.equal(address.search,'');assert.equal(address.hash,'');
  assert.ok(Number(address.port)>=1024);assert.ok(nodeModules??process.env.M40_TEST_NODE_MODULES);
  const require=createRequire(import.meta.url),pgPath=require.resolve('pg',{paths:[nodeModules??process.env.M40_TEST_NODE_MODULES]});
  const imported=await import(pathToFileURL(pgPath).href),Pool=imported.Pool??imported.default.Pool;
  const admin=new Pool({connectionString:address.href,max:1,connectionTimeoutMillis:5000});
  if(resumeFixture){assert.equal(resumeFixture.schema,'superwin/m40-qa-resume/v1');assert.equal(resumeFixture.fixture,true);
    assert.match(resumeFixture.database,/^m40_disposable_[a-f0-9]{32}$/);assert.match(resumeFixture.user,/^m40-fixture-player-[a-f0-9-]{36}$/);
    assert.match(resumeFixture.house,/^m40-fixture-house-[a-f0-9-]{36}$/);assert.match(resumeFixture.cookie,/^[a-f0-9]{64}$/);}
  const database=resumeFixture?.database??'m40_disposable_'+randomUUID().replaceAll('-','');assert.match(database,/^m40_disposable_[a-f0-9]{32}$/);
  let created=false,pool,closed=false;
  async function close(){if(closed)return;closed=true;if(pool)await pool.end();await delay(100);if(created)await admin.query('DROP DATABASE "'+database+'"');await admin.end();}
  try{
    if(!resumeFixture){await admin.query('CREATE DATABASE "'+database+'"');created=true;}address.pathname='/'+database;
    pool=new Pool({connectionString:address.href,max:20,connectionTimeoutMillis:5000,statement_timeout:15000,idle_in_transaction_session_timeout:20000});
    if(!resumeFixture){await pool.query(await readFile(new URL('./postgres-base.sql',import.meta.url),'utf8'));
      await pool.query(await readFile(new URL('./current-slot-contract.sql',import.meta.url),'utf8'));}
    const archive=JSON.parse(execFileSync('git',['show','6ca69ac65b1d1cc2b31c1800e32494f7e1f4cec2:release-artifacts/new90/runtime-r1/public-host.json'],{maxBuffer:1024*1024}));
    const runtime=archive.newFiles.find(file=>file.path==='native72-batch01/new90-superwilds-runtime.mjs');
    assert.equal(sha(runtime.source),'e686644d058cbbe41e2455090c4752f0d3ed43c08f0a71fd91a951d748288e3b');
    const actual=await import('data:text/javascript;base64,'+Buffer.from(runtime.source).toString('base64'));
    if(!resumeFixture)await actual.prepareSuperWildsRuntimeSchema(pool,{allowInstall:true});
    const houses=new Map();let accepting=true,release=true,x2=true,sampleCount=0;
    const houseFor=user=>{const house=houses.get(user);if(!house)fail('ISOLATED_HOUSE_NOT_REGISTERED');return house;};
    const raw=bindCurrentHostCallbacks({pool,houseFor,hash:sha,fail:(status,message)=>fail(message,status)});
    async function transaction(operation){const client=await pool.connect();try{
      await client.query('BEGIN ISOLATION LEVEL READ COMMITTED');await client.query("SET LOCAL lock_timeout='10s'");await client.query("SET LOCAL statement_timeout='15s'");
      const result=await operation(client);await client.query('COMMIT');return result;
    }catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}}
    const activeRound=async(client,user)=>{const rows=await client.query("SELECT id,game_id FROM sw_native_library.rounds WHERE user_id=$1 AND status='active' ORDER BY created_at,id LIMIT 2",[user]);if(rows.rowCount>1)fail('MULTIPLE_NATIVE_ACTIVE_ROUNDS');return rows.rows[0]?{roundId:rows.rows[0].id,gameId:rows.rows[0].game_id}:null;};
    const dependencies={...raw,transaction,hash:sha,cash,houseFor,authenticate:raw.authenticate,
      balance:raw.rawBalance,lockWallets:raw.rawLockWallets,accepting:()=>accepting,
      sessionGuard:(request,user)=>sha('fresh-account-session-v1\0'+user+'\0'+request.headers.get('cookie').split('=')[1]),
      activeRound,assertNoActive:async(client,user)=>{const active=await activeRound(client,user);if(active)fail('FINISH_ACTIVE_ROUND:'+active.gameId,409);},
      assertPlayerCapacity:async(client,user,before,stake,maximum)=>{const rows=await client.query('SELECT max_balance FROM sw_rebuild.account_limits WHERE user_id=$1',[user]);const cap=rows.rows[0]?.max_balance;if(cap!==undefined&&cap!==null&&before-stake+maximum>BigInt(cap))fail('ACCOUNT_BALANCE_LIMIT',409);},
      publicGames:()=>[],
    };
    const extension=await actual.createSuperWildsRuntimeHost({dependencies,rawBalance:raw.rawBalance,rawLockWallets:raw.rawLockWallets,
      origin,configuration:{attach:true,release:'m40-disposable-existing-host',getApprovedModel:async()=>null,releaseEnabled:()=>false,gambleEnabled:()=>false},
      createRoutes:()=>({handles:()=>false,state:async()=>null,spin:async()=>null,gamble:async()=>null})});
    const winningStops=MODEL.strips.map(strip=>(strip.indexOf('seven')+2)%24);
    const binding=createM40Binding({dependencies:extension.dependencies,guardLegacy:extension.binding.guardLegacy,
      guardLegacyAction:extension.binding.guardLegacyAction,releaseEnabled:()=>release,gambleEnabled:()=>x2,origin,
      fixture:deterministic?{isolated:true,sample:({bet,roundId})=>{sampleCount++;return roundFromStops({bet,roundId,stops:winningStops,wheel:1});},colorIndex:()=>0}:null});
    async function seed({player=10000000n,house=1000000000n,sharedHouse}={}){
      const user='m40-fixture-player-'+randomUUID(),houseId=sharedHouse??'m40-fixture-house-'+randomUUID(),cookie=randomBytes(32).toString('hex');
      await transaction(async client=>{
        await client.query("INSERT INTO sw_rebuild.users VALUES($1,'player','active')",[user]);
        if(!sharedHouse){await client.query("INSERT INTO sw_rebuild.users VALUES($1,'house','active')",[houseId]);await client.query('INSERT INTO sw_rebuild.wallets VALUES($1,$2)',[houseId,String(house)]);}
        await client.query('INSERT INTO sw_rebuild.wallets VALUES($1,$2)',[user,String(player)]);
        await client.query('INSERT INTO sw_rebuild.sessions VALUES($1,$2,$3)',[sha(cookie),user,Date.now()+600000]);
        await client.query('INSERT INTO sw_rebuild.account_limits VALUES($1,NULL)',[user]);
      });houses.set(user,houseId);
      const request=new Request(origin+'/api/slots/spin',{method:'POST',headers:{cookie:'sw_session='+cookie,origin,'content-type':'application/json'}});
      return {user,house:houseId,cookie,request,guard:dependencies.sessionGuard(request,user)};
    }
    const body=(p,changes={})=>({gameId:GAME_ID,bet:'0.40',roundToken:randomUUID(),sessionGuard:p.guard,...IDENTITY,...changes});
    const gamble=(p,parent,changes={})=>({gameId:GAME_ID,roundId:parent.roundId,roundToken:randomUUID(),sessionGuard:p.guard,...IDENTITY,choice:'RED',expectedAttempt:1,expectedStake:parent.finalWin,...changes});
    async function snapshot(p){
      const tables={wallets:['SELECT id,balance::text FROM sw_rebuild.wallets WHERE id=ANY($1::text[]) ORDER BY id',[[p.user,p.house]]],
        transfers:['SELECT * FROM sw_rebuild.transfers WHERE actor=$1 ORDER BY id',[p.user]],
        ledger:['SELECT l.* FROM sw_rebuild.ledger l JOIN sw_rebuild.transfers t ON t.id=l.transfer_id WHERE t.actor=$1 ORDER BY transfer_id,wallet_id',[p.user]],
        rounds:['SELECT * FROM sw_nine.game_rounds WHERE user_id=$1 ORDER BY round_id',[p.user]],
        actions:['SELECT * FROM sw_nine.actions WHERE user_id=$1 ORDER BY id',[p.user]],
        transactions:['SELECT * FROM sw_nine.wallet_transactions WHERE user_id=$1 ORDER BY id',[p.user]],
        shared:['SELECT * FROM sw_rebuild.rounds WHERE user_id=$1 ORDER BY settled_order',[p.user]]};
      return Object.fromEntries(await Promise.all(Object.entries(tables).map(async([key,[sql,params]])=>[key,(await pool.query(sql,params)).rows])));
    }
    let resumedPlayer=null;
    if(resumeFixture){
      const {user,house,cookie}=resumeFixture;
      const found=await pool.query("SELECT u.id FROM sw_rebuild.users u JOIN sw_rebuild.sessions s ON s.user_id=u.id WHERE u.id=$1 AND u.role='player' AND u.status='active' AND s.token=$2",[user,sha(cookie)]);
      assert.equal(found.rowCount,1,'Only the saved synthetic fixture account may be resumed.');
      assert.equal((await pool.query('SELECT id FROM sw_rebuild.wallets WHERE id=ANY($1::text[])',[[user,house]])).rowCount,2);
      // Extend only this known fictional session; financial rows are untouched.
      await pool.query('UPDATE sw_rebuild.sessions SET expires=$1 WHERE user_id=$2 AND token=$3',[Date.now()+3600000,user,sha(cookie)]);
      houses.set(user,house);
      const request=new Request(origin+'/api/slots/spin',{method:'POST',headers:{cookie:'sw_session='+cookie,origin,'content-type':'application/json'}});
      resumedPlayer={user,house,cookie,request,guard:dependencies.sessionGuard(request,user)};
    }
    const controls={get accepting(){return accepting;},set accepting(value){accepting=value;},get release(){return release;},set release(value){release=value;},get x2(){return x2;},set x2(value){x2=value;},get sampleCount(){return sampleCount;}};
    return {binding,seed,body,gamble,snapshot,pool,raw,transaction,controls,close,database,resumedPlayer,dependencies:extension.dependencies};
  }catch(error){await close();throw error;}
}
