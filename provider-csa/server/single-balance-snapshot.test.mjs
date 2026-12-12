import assert from 'node:assert/strict';
import test from 'node:test';
import {createHash,createHmac,randomUUID} from 'node:crypto';
import pg from 'pg';
import {createCsaPostgresStore} from './postgres.mjs';
import {withBalanceSnapshots} from './balance-snapshot.mjs';

const base=process.env.CSA_QA_DATABASE_URL||'postgres://postgres:csa-local-test-only@127.0.0.1:55432/csa_qa';
if(!/^postgres:\/\/[^@]+@(?:127\.0\.0\.1|localhost):55432\/csa_qa$/.test(base))throw Error('LOCAL_DISPOSABLE_DATABASE_REQUIRED');
test('the private handler single-wallet balance read does not lock or wait for an uncommitted movement',async()=>{
 const admin=new pg.Pool({connectionString:base,max:1}),name='single_balance_'+randomUUID().replaceAll('-','');
 await admin.query('CREATE DATABASE '+name);const url=new URL(base);url.pathname='/'+name;
 const connectionString=url.href,pool=new pg.Pool({connectionString,max:2}),reads=new pg.Pool({connectionString,max:2});
 const token='a'.repeat(64),env={DATABASE_URL:connectionString,CSA_KEY_ID:'single-balance-fixture',CSA_SECRET:'isolated-single-balance-proof'};
 let holder;
 try{
  await pool.query(`CREATE SCHEMA sw_rebuild;
   CREATE TABLE sw_rebuild.users(id text PRIMARY KEY,role text,status text);
   CREATE TABLE sw_rebuild.wallets(id text PRIMARY KEY,balance bigint);
   CREATE TABLE sw_rebuild.sessions(token text PRIMARY KEY,user_id text,expires bigint);
   INSERT INTO sw_rebuild.users VALUES('player','player','active');
   INSERT INTO sw_rebuild.wallets VALUES('player',100000);`);
  await pool.query('INSERT INTO sw_rebuild.sessions VALUES($1,$2,$3)',[createHash('sha256').update(token).digest('hex'),'player',Date.now()+3600000]);
  const store=createCsaPostgresStore({pool,accountId:env.CSA_KEY_ID});
  const authenticated=new Request('https://fixture.invalid/api/wallet/balance',{headers:{cookie:'sw_session='+token}});
  // Use the original authenticated balance reader, whose exact SQL is also
  // present in the deployed private callback. No financial operation is replaced.
  const app=withBalanceSnapshots({fetch:async()=>Response.json(await store.clientBalance(authenticated))},{pool:reads,env});
  const request=(type='balance')=>{
   const body=JSON.stringify({type,player_id:'fixture-player',currency:'ETB',...(type==='balance'?{}:{transaction_id:'fixture-debit',amount:100,rollback:false})}),timestamp=String(Math.floor(Date.now()/1000));
   return new Request('https://fixture.invalid/api/csa/wallet',{method:'POST',body,headers:{'content-type':'application/json','x-csa-key-id':env.CSA_KEY_ID,'x-csa-timestamp':timestamp,'x-csa-signature':createHmac('sha256',env.CSA_SECRET).update(timestamp+'.'+body).digest('hex')}});
  };
  holder=await pool.connect();await holder.query('BEGIN');await holder.query("UPDATE sw_rebuild.wallets SET balance=90000 WHERE id='player'");
  const started=performance.now(),reply=await app.fetch(request());
  assert.deepEqual(await reply.json(),{status:'OK',balance:100000});assert(performance.now()-started<1000);
  await holder.query('COMMIT');holder.release();holder=null;
  assert.deepEqual(await(await app.fetch(request())).json(),{status:'OK',balance:90000});
  holder=await pool.connect();await holder.query('BEGIN');await holder.query("SELECT id FROM sw_rebuild.wallets WHERE id='player' FOR UPDATE");
  // A movement cannot borrow the read-only balance exception.
  await assert.rejects(()=>app.fetch(request('debit')),error=>error.code==='55P03');
  await holder.query('ROLLBACK');holder.release();holder=null;
  await pool.query("UPDATE sw_rebuild.users SET status='blocked' WHERE id='player'");
  await assert.rejects(()=>app.fetch(request()),error=>error.code==='ACTIVE_PLAYER_SESSION_REQUIRED');
 }finally{
  if(holder){await holder.query('ROLLBACK');holder.release();}
  await Promise.all([pool.end(),reads.end()]);await admin.query('DROP DATABASE '+name);await admin.end();
 }
});
