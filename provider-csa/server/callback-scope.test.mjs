import test from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import {randomUUID,createHmac} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {auditRoundScope} from './callback-scope.mjs';
import {withBalanceSnapshots} from './balance-snapshot.mjs';
import {createCsaPostgresStore} from './postgres.mjs';
import {createCsaWalletHandler} from './handler.mjs';
import {createCallbackQueue} from './callback-queue.mjs';
import {observeWalletReleases} from './wallet-lock-admission.mjs';

test('explicit grant, replay identity, immutable receipts and current committed balance',async()=>{
 const root=new URL('postgres://postgres:csa-local-test-only@127.0.0.1:55432/csa_qa');
 const admin=new pg.Pool({connectionString:root.href,max:1}),db='owner_scope_'+randomUUID().replaceAll('-','');
 await admin.query('CREATE DATABASE '+db);root.pathname='/'+db;
 const env={DATABASE_URL:root.href,CSA_KEY_ID:'account',CSA_SECRET:'local-fixture'};
 const make=()=>new pg.Pool({connectionString:root.href,max:4}),pool=make(),movementPool=make();
 observeWalletReleases(movementPool);
 try{
  await pool.query(await readFile(new URL('./schema.sql',import.meta.url),'utf8'));
  await pool.query(`INSERT INTO sw_rebuild.users(id,role,status) VALUES ('one','player','active'),('two','player','active'),('house','system','active');
  INSERT INTO sw_rebuild.wallets VALUES('one',10000),('two',10000),('house',100000);
  INSERT INTO sw_csa.players(account_id,player_id,currency,user_id,email,phone) VALUES ('account','stable','ETB','one','a@example.test','+251911000000'),('account','other','ETB','two','b@example.test','+251911000001');
  CREATE TABLE IF NOT EXISTS sw_rebuild.sessions(token text,user_id text,expires bigint);
  CREATE TABLE sw_csa.play_sessions(id uuid PRIMARY KEY,account_id text,player_id text,provider_player_id text,user_id text,game_id text,currency text,auth_hash text,expires bigint,state text);
  ALTER TABLE sw_csa.transactions ADD COLUMN play_session_id uuid;`);
  const id=randomUUID(),expiry=Date.now()+3600000;
  await pool.query("INSERT INTO sw_rebuild.sessions(token,user_id,expires) VALUES('login','one',$1)",[expiry]);
  await pool.query("INSERT INTO sw_csa.play_sessions VALUES($1,'account','stable','alias','one','game','ETB','login',$2,'active')",[id,expiry]);
  const store=createCsaPostgresStore({pool,accountId:'account'});
  const handler=createCsaWalletHandler({store,keyId:'account',secret:env.CSA_SECRET});
  let calls=0;
  const app=withBalanceSnapshots({fetch:r=>{calls++;return handler.handle(r);}},{env,pool,movementPool,movementQueue:createCallbackQueue(),walletLockAdmission:true});
  const payload={player_id:'stable',currency:'ETB',session_id:id,type:'debit',transaction_id:'bet',amount:100,game_id:'game',round_id:'r',reason:'bet'};
  async function send(extra={},key='bet'){
   const raw=JSON.stringify({...payload,...extra}),ts=String(Math.floor(Date.now()/1000));
   const signature=createHmac('sha256',env.CSA_SECRET).update(ts+'.'+raw).digest('hex');
   return (await app.fetch(new Request('https://fixture.invalid/api/csa/wallet',{method:'POST',body:raw,
    headers:{'content-type':'application/json','x-csa-key-id':'account','x-csa-timestamp':ts,'x-csa-signature':signature,'idempotency-key':key}}))).json();
  }
  for(const extra of [{session_id:randomUUID()},{play_session_id:randomUUID()},{game_id:'other'},{player_id:'other'},{round_id:null}]){
   assert.deepEqual(await send(extra),{status:'ERROR'});
  }
  assert.deepEqual(await send({},'different'),{status:'ERROR'});assert.equal(calls,0);
  assert.deepEqual(await send(),{status:'OK',balance:9900});
  assert.deepEqual(await send({transaction_id:'bet2',round_id:'other'},'bet2'),{status:'OK',balance:9800});
  const lock=await pool.connect();
  try{
   await lock.query("BEGIN; SELECT id FROM sw_rebuild.wallets WHERE id='house' FOR UPDATE");
   assert.deepEqual(await send(),{status:'OK',balance:9800});
   assert.equal(calls,2);
  }finally{await lock.query('ROLLBACK');lock.release();}
  assert.deepEqual(await send({amount:101}),{status:'ERROR'});
  assert.deepEqual(await send({type:'credit',transaction_id:'credit',round_id:'wrong'},'credit'),{status:'ERROR'});
  await pool.query("UPDATE sw_csa.play_sessions SET state='ended'");
  assert.deepEqual(await send({type:'balance'}),{status:'ERROR'});
  let result;await auditRoundScope(make,'account',e=>result=e);
  assert.equal(result.nonnegative,true,JSON.stringify(result));assert.equal(result.bindings[0].checked,2);
  assert.equal((await pool.query('SELECT sum(delta)::text AS net FROM sw_rebuild.ledger')).rows[0].net,'0');
 }finally{await pool.end();await movementPool.end();await admin.query('DROP DATABASE '+db);await admin.end();}
});
