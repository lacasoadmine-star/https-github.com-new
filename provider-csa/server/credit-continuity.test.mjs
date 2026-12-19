import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac,randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import pg from 'pg';
import {providerPlayerId} from './contract.mjs';
import {createCsaPostgresStore} from './postgres.mjs';
import {createCsaWalletHandler} from './handler.mjs';
import {withBalanceSnapshots} from './balance-snapshot.mjs';
import {createCreditRecovery} from './credit-recovery.mjs';
import {createCallbackQueue} from './callback-queue.mjs';
import {observeWalletReleases} from './wallet-lock-admission.mjs';

test('actual signed credit survives a lost post-commit reply and repeats while the shared wallet is locked',async()=>{
 const url=new URL('postgres://postgres:csa-local-test-only@127.0.0.1:55432/csa_qa');
 const root=new pg.Pool({connectionString:url.href,max:1}),db='lost_credit_'+randomUUID().replaceAll('-','');
 await root.query('CREATE DATABASE '+db);url.pathname='/'+db;
 const env={DATABASE_URL:url.href,CSA_KEY_ID:'local-only',CSA_SECRET:'local-fixture-only'};
 const pool=new pg.Pool({connectionString:url.href,max:5}),writes=new pg.Pool({connectionString:url.href,max:4});
 const proofs=new pg.Pool({connectionString:url.href,max:4,options:'-c default_transaction_read_only=on -c statement_timeout=150ms'});
 const player=providerPlayerId(env.CSA_KEY_ID,'player');observeWalletReleases(writes);
 try{
  await pool.query(await readFile(new URL('./schema.sql',import.meta.url),'utf8'));
  await pool.query("INSERT INTO sw_rebuild.users(id,role,status) VALUES('player','player','active'),('house','system','active');INSERT INTO sw_rebuild.wallets VALUES('player',1000),('house',100000)");
  await pool.query("INSERT INTO sw_csa.players(account_id,player_id,currency,user_id,email,phone) VALUES($1,$2,'ETB','player','a@example.test','+251911000001')",[env.CSA_KEY_ID,player]);
  const handler=createCsaWalletHandler({store:createCsaPostgresStore({pool,accountId:env.CSA_KEY_ID}),keyId:env.CSA_KEY_ID,secret:env.CSA_SECRET});
  let calls=0;
  const app=withBalanceSnapshots({fetch:async req=>{
   const reply=await handler.handle(req);
   if(++calls===1)throw Error('post-commit connection lost');
   return reply;
  }},{env,pool,movementQueue:createCallbackQueue(),movementPool:writes,walletLockAdmission:true,
   recoverCredit:createCreditRecovery({pool:proofs,accountId:env.CSA_KEY_ID})});
  async function send(extra={},valid=true){
   const raw=JSON.stringify({type:'credit',player_id:player,currency:'ETB',game_id:'A',round_id:'played',transaction_id:'win',amount:501,...extra});
   const ts=String(Math.floor(Date.now()/1000)),sig=createHmac('sha256',env.CSA_SECRET).update(ts+'.'+raw).digest('hex');
   return (await app.fetch(new Request('https://fixture.invalid/api/csa/wallet',{method:'POST',headers:{'content-type':'application/json',
    'x-csa-key-id':env.CSA_KEY_ID,'x-csa-timestamp':ts,'x-csa-signature':valid?sig:'0'.repeat(64),'idempotency-key':extra.transaction_id||'win'},body:raw}))).json();
  }
  const accepted={status:'OK',balance:1501};
  assert.deepEqual(await send(),accepted);
  const blocker=await pool.connect();
  try{
   await blocker.query("BEGIN; SELECT id FROM sw_rebuild.wallets WHERE id='house' FOR UPDATE");
   const repeats=await Promise.all(Array.from({length:40},(_,timestamp)=>send({timestamp})));
   for(const reply of repeats)assert.deepEqual(reply,accepted);
   assert.equal(calls,1);
  }finally{await blocker.query('ROLLBACK');blocker.release();}
  assert.deepEqual(await send({amount:502}),{status:'ERROR'});
  assert.deepEqual(await send({round_id:'wrong'}),{status:'ERROR'});
  assert.deepEqual(await send({game_id:'B'}),{status:'ERROR'});
  assert.deepEqual(await send({},false),{status:'ERROR'});
  assert.deepEqual((await pool.query("SELECT count(*)::int receipts FROM sw_csa.transactions")).rows[0],{receipts:1});
  assert.deepEqual((await pool.query('SELECT count(*)::int legs,sum(delta)::text net FROM sw_rebuild.ledger')).rows[0],{legs:2,net:'0'});
  // Block the user mapping and the independent transaction key in turn.
  // Neither control may force a valid credit through the 1.5 s SQL timeout.
  for(const kind of ['player','receipt']){
   const locked=await pool.connect(),ref='held-'+kind;
   try{
    await locked.query('BEGIN');
    if(kind==='player')await locked.query("SELECT id FROM sw_rebuild.users WHERE id='player' FOR UPDATE");
    else await locked.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[JSON.stringify(['csa',env.CSA_KEY_ID,ref])]);
    const expected=kind==='player'?1501:2002;
    assert.deepEqual(await send({type:'balance'}),{status:'OK',balance:expected});
    const pending=send({transaction_id:ref,round_id:ref});
    await new Promise(resolve=>setTimeout(resolve,1800));
    const waits=await pool.query("SELECT count(*)::int n FROM pg_stat_activity WHERE datname=current_database() AND wait_event_type='Lock'");
    assert.equal(waits.rows[0].n,0);
    assert.equal((await locked.query("SELECT balance::int FROM sw_rebuild.wallets WHERE id='player'")).rows[0].balance,expected);
    await locked.query('ROLLBACK');
    assert.deepEqual(await pending,{status:'OK',balance:expected+501});
   }finally{await locked.query('ROLLBACK');locked.release();}
  }
  assert.deepEqual((await pool.query('SELECT count(*)::int legs,sum(delta)::text net FROM sw_rebuild.ledger')).rows[0],{legs:6,net:'0'});
 }finally{await Promise.all([pool.end(),writes.end(),proofs.end()]);await root.query('DROP DATABASE '+db);await root.end();}
});
