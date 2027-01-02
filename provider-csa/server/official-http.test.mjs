import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir}from'node:fs/promises';
import{createHash,createHmac}from'node:crypto';
import pg from'pg';
import{createCsaPostgresStore}from'./postgres.mjs';
import{createCsaWalletHandler}from'./handler.mjs';
import{providerPlayerId}from'./contract.mjs';
import{createWalletExpressServer}from'./release/express-server.mjs';
// Hard refusal to touch a production database. Run this file sequentially with postgres.test.mjs.
const connectionString=process.env.CSA_QA_DATABASE_URL||'postgres://postgres:csa-local-test-only@127.0.0.1:55432/csa_qa';
if(!/^postgres:\/\/[^@]+@(?:127\.0\.0\.1|localhost):55432\/csa_qa$/.test(connectionString))throw Error('LOCAL_DISPOSABLE_CSA_DATABASE_REQUIRED');
const pool=new pg.Pool({connectionString,max:30}),accountId='official-fixture',secret='test-only-not-production',uid='official-player',token='b'.repeat(64),playerId=providerPlayerId(accountId,uid);
const bootstrap=await readFile(new URL('./canonical-bootstrap.sql',import.meta.url),'utf8'),migration=await readFile(new URL('./migration.sql',import.meta.url),'utf8');
const store=createCsaPostgresStore({pool,accountId}),handler=createCsaWalletHandler({store,keyId:accountId,secret,origin:'https://player.example'});
const server=createWalletExpressServer({fetch:async r=>await handler.handle(r)||Response.json({status:'ERROR',error:'NOT_FOUND'},{status:404})},
 {CSA_KEY_ID:accountId,CSA_SECRET:secret});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port;
const body=(action,transactionId,amount=100,extra={})=>({action,userId:playerId,currency:'ETB',amount,transactionId,roundId:'round-1',...extra});
async function send(action,payload,headers={},raw=JSON.stringify(payload),path='/api/wallet/callback/'+action){
 const timestamp=String(Math.floor(Date.now()/1000));return fetch(base+path,{method:'POST',headers:{'content-type':'application/json','X-CSA-Key-Id':accountId,'X-CSA-Timestamp':timestamp,'X-CSA-Signature':createHmac('sha256',secret).update(timestamp+'.'+raw).digest('hex'),...headers},body:raw});
}
async function funds(){return Number((await pool.query('SELECT balance FROM sw_rebuild.wallets WHERE id=$1',[uid])).rows[0].balance);}
async function counts(){return(await pool.query('SELECT (SELECT count(*)::int FROM sw_csa.transactions) receipts,(SELECT count(*)::int FROM sw_csa.ledger_entries) ledger,(SELECT count(*)::int FROM sw_rebuild.transfers) transfers')).rows[0];}
async function reset(){
 await pool.query('DROP SCHEMA IF EXISTS sw_csa CASCADE;DROP SCHEMA IF EXISTS sw_rebuild CASCADE');await pool.query(bootstrap);await pool.query(migration);
 await pool.query("INSERT INTO sw_rebuild.users(id,role,status,phone) VALUES($1,'player','active','0911000000'),('house','system','active',NULL)",[uid]);
 await pool.query("INSERT INTO sw_rebuild.wallets(id,balance) VALUES($1,10000),('house',100000000)",[uid]);
 await pool.query('INSERT INTO sw_rebuild.sessions(token,user_id,expires)VALUES($1,$2,$3)',[createHash('sha256').update(token).digest('hex'),uid,Date.now()+3600000]);
 await store.profile(new Request('https://player.example/api/csa/session',{headers:{cookie:'sw_session='+token}}),{register:true});
}
const cases=[];
try{await test('official callbacks: actual Express HTTP and PostgreSQL transactions',async t=>{
 const check=async(name,fn)=>t.test(name,async()=>{await reset();await fn();cases.push(name);});
 await check('named callback enforces 1.00 ETB for new stakes and accepts smaller prizes',async()=>{
  for(const value of [1,20,99]){
   const reply=await send('debit',body('debit','tiny-'+value,value,{gameId:'69877'}));
   assert.equal(reply.status,400);
   assert.equal((await reply.json()).error,'MINIMUM_BET_ETB');
  }
  assert.equal(await funds(),10000);
  assert.deepEqual(await counts(),{receipts:0,ledger:0,transfers:0});
  assert.equal((await send('debit',body('debit','minimum',100))).status,200);
  assert.equal((await send('credit',body('credit','prize',15))).status,200);
  assert.equal(await funds(),9915);
 });
 await check('valid debit and provider credit return only safe fields and preserve double entry',async()=>{
  const debit=await send('debit',body('debit','bet'));assert.equal(debit.status,200);assert.deepEqual(await debit.json(),{status:'OK',roundId:'round-1',winAmount:0,balance:9900});
  const credit=await send('credit',body('credit','win',735));assert.deepEqual(await credit.json(),{status:'OK',roundId:'round-1',winAmount:735,balance:10635});
  const rows=(await pool.query('SELECT entry_type,amount,balance_before,balance_after,metadata FROM sw_csa.ledger_entries ORDER BY created_at')).rows;
  assert.deepEqual(rows.map(r=>r.entry_type),['DEBIT','CREDIT']);assert.deepEqual(Object.keys(rows[0].metadata).sort(),['direction','protocol','providerRollback']);
  assert.equal((await pool.query('SELECT sum(delta) AS total FROM sw_rebuild.ledger')).rows[0].total,'0');
 });
 await check('295.75 ETB supports a 2.00 ETB spin, one debit on retry, and one cancellation',async()=>{
  await pool.query('UPDATE sw_rebuild.wallets SET balance=$1 WHERE id=$2',[29575,uid]);
  const bet=body('debit','two-birr',200);
  for(let attempt=0;attempt<2;attempt++){
   const r=await send('debit',bet);assert.equal(r.status,200);
   assert.equal((await r.json()).balance,29375);
  }
  const undo=body('rollback','cancel-two-birr',200,{originalTransactionId:bet.transactionId});
  for(let attempt=0;attempt<2;attempt++)assert.equal((await(await send('rollback',undo)).json()).balance,29575);
  assert.equal(await funds(),29575);assert.deepEqual(await counts(),{receipts:2,ledger:2,transfers:2});
 });
 await check('insufficient balance is stable across replay, even after a later provider payout',async()=>{
  const p=body('debit','too-big',10001);assert.equal((await send('debit',p)).status,409);await send('credit',body('credit','bonus',500));
  const retry=await send('debit',p);assert.equal(retry.status,409);assert.equal((await retry.json()).balance,10500);assert.deepEqual(await counts(),{receipts:2,ledger:2,transfers:1});
 });
 await check('twenty concurrent duplicate callbacks move money exactly once',async()=>{
  const r=await Promise.all(Array.from({length:20},()=>send('debit',body('debit','same',200))));assert(r.every(x=>x.status===200));assert.equal(await funds(),9800);assert.deepEqual(await counts(),{receipts:1,ledger:1,transfers:1});
 });
 await check('a 50 ETB bet and its provider payout each post once across retries',async()=>{
  const bet=body('debit','fifty-etb-bet',5000);
  const repeats=await Promise.all([send('debit',bet),send('debit',bet)]);
  for(const response of repeats)assert.equal((await response.json()).balance,5000);
  const changed=await send('debit',{...bet,amount:5100});
  assert.equal(changed.status,409);
  const win=body('credit','fifty-etb-result',1700);
  const payouts=await Promise.all([send('credit',win),send('credit',win)]);
  for(const response of payouts)assert.equal((await response.json()).balance,6700);
  const replay=await send('debit',bet);
  assert.equal((await replay.json()).balance,6700);
  assert.equal(await funds(),6700);
  assert.deepEqual(await counts(),{receipts:2,ledger:2,transfers:2});
 });
 await check('a shared round ID preserves independent player results and credits once across callback paths',async()=>{
  const other='independent-player',otherId=providerPlayerId(accountId,other);
  await pool.query("INSERT INTO sw_rebuild.users(id,role,status) VALUES($1,'player','active')",[other]);
  await pool.query('INSERT INTO sw_rebuild.wallets(id,balance) VALUES($1,10000)',[other]);
  await pool.query("INSERT INTO sw_csa.players(account_id,player_id,currency,user_id,email,phone) VALUES($1,$2,'ETB',$3,'another@example.test','+251911000002')",[accountId,otherId,other]);
  const first=body('debit','player-bet',200,{gameId:'shared-title'});
  const second=body('debit','other-bet',200,{gameId:'shared-title',userId:otherId});
  const bets=await Promise.all([send('debit',first),send('debit',second)]);
  for(const response of bets)assert.equal((await response.json()).balance,9800);

  const win=body('credit','other-win',735,{gameId:'shared-title',userId:otherId});
  const legacy={type:'credit',player_id:otherId,currency:'ETB',amount:735,transaction_id:'other-win',round_id:'round-1',game_id:'shared-title'};
  const [official,replay]=await Promise.all([
   send('credit',win),send('credit',legacy,{},JSON.stringify(legacy),'/api/csa/wallet'),
  ]);
  assert.deepEqual(await official.json(),{status:'OK',roundId:'round-1',winAmount:735,balance:10535});
  assert.deepEqual(await replay.json(),{status:'OK',balance:10535});
  const crossPlayer=await send('credit',{...win,userId:playerId});
  assert.equal(crossPlayer.status,409);
  assert.equal(await funds(),9800);
  assert.equal((await pool.query('SELECT balance FROM sw_rebuild.wallets WHERE id=$1',[other])).rows[0].balance,'10535');
  assert.deepEqual(await counts(),{receipts:3,ledger:3,transfers:3});
  assert.equal((await pool.query('SELECT sum(delta) AS total FROM sw_rebuild.ledger')).rows[0].total,'0');
 });
 await check('distinct concurrent debits never overspend or create a negative balance',async()=>{
  const r=await Promise.all(Array.from({length:20},(_,i)=>send('debit',body('debit','bet-'+i,1000))));assert.equal(r.filter(x=>x.status===200).length,10);assert.equal(r.filter(x=>x.status===409).length,10);assert.equal(await funds(),0);assert.deepEqual(await counts(),{receipts:20,ledger:20,transfers:10});
 });
 await check('idempotent response uses current balance; conflicting payload reusing a key is rejected',async()=>{
  await send('debit',body('debit','first',100));await send('credit',body('credit','second',500));assert.equal((await(await send('debit',body('debit','first',100))).json()).balance,10400);
  for(const p of[body('credit','first',100),body('debit','first',101),body('debit','first',100,{roundId:'changed'})])assert.equal((await send(p.action,p)).status,409);
  assert.equal(await funds(),10400);assert.equal((await counts()).transfers,2);
 });
 await check('rollback/cancel reverses the exact successful debit once, with its own receipt',async()=>{
  await send('debit',body('debit','original',300));const p=body('rollback','undo',300,{originalTransactionId:'original'});
  assert.equal((await send('rollback',p)).status,200);assert.equal((await send('cancel',{...p,action:'cancel'})).status,200);
  assert.equal((await send('rollback',{...p,transactionId:'undo-again'})).status,409);assert.equal(await funds(),10000);assert.deepEqual(await counts(),{receipts:2,ledger:2,transfers:2});
 });
 await check('rollback rejects nonexistent, refused, mismatched and cross-player originals',async()=>{
  await send('debit',body('debit','refused',10001));await send('debit',body('debit','accepted',100));
  for(const [originalTransactionId,amount,roundId]of[['missing',100,'round-1'],['refused',10001,'round-1'],['accepted',101,'round-1'],['accepted',100,'another']])assert.equal((await send('rollback',body('rollback','r-'+originalTransactionId+amount+roundId,amount,{originalTransactionId,roundId}))).status,409);
  assert.equal(await funds(),9900);assert.equal((await counts()).transfers,1);
 });
 await check('reversing a credit cannot overdraw a player; a retry retains the refused outcome',async()=>{
  await send('credit',body('credit','original',100));await send('debit',body('debit','spent',10100));
  const p=body('rollback','undo-credit',100,{originalTransactionId:'original'});assert.equal((await send('rollback',p)).status,409);assert.equal(await funds(),0);
  await send('credit',body('credit','later',100));assert.equal((await send('rollback',p)).status,409);assert.equal(await funds(),100);
 });
 await check('invalid HMAC, wrong key, expired, future and tampered requests mutate nothing',async()=>{
  const p=body('debit','invalid');for(const h of[{'X-CSA-Signature':'0'.repeat(64)},{'X-CSA-Key-Id':'other'},{'X-CSA-Timestamp':String(Math.floor(Date.now()/1000)-61)},{'X-CSA-Timestamp':String(Math.floor(Date.now()/1000)+61)}])assert.equal((await send('debit',p,h)).status,401);
  const ts=String(Math.floor(Date.now()/1000)),original=JSON.stringify(p),signature=createHmac('sha256',secret).update(ts+'.'+original).digest('hex');assert.equal((await send('debit',{...p,amount:999},{'X-CSA-Timestamp':ts,'X-CSA-Signature':signature})).status,401);
  const r=await send('credit',body('debit','path-tamper'));assert.equal(r.status,400);assert.equal(await funds(),10000);assert.deepEqual(await counts(),{receipts:0,ledger:0,transfers:0});
 });
 await check('strict ETB positive minor units and required identity/transaction/round fields',async()=>{
  for(const extra of[{amount:0},{amount:-1},{amount:.5},{amount:Number.MAX_SAFE_INTEGER+1},{currency:'USD'},{roundId:''},{transactionId:''},{userId:''},{unexpected:'value'},{action:'balance'}])assert.equal((await send('debit',body('debit','invalid',100,extra))).status,400);
  assert.equal((await send('debit',body('debit','unmapped',100,{userId:'unknown'}))).status,404);assert.equal((await counts()).receipts,0);
 });
 await check('named callback routes reject ambiguous signed fields and preserve exactly representable minor units',async()=>{
  const p=body('credit','exact-credit',735),raw=JSON.stringify(p);
  for(const [wire,error] of [
   [raw.replace('735','735.00000000000000001'),'INVALID_AMOUNT'],
   [raw.replace('735','9007199254740990.5'),'INVALID_AMOUNT'],
   [raw.slice(0,-1)+',"\\u0061mount":736}','AMBIGUOUS_CALLBACK_FIELD'],
   [raw.slice(0,-1)+',"userId":"other"}','AMBIGUOUS_CALLBACK_FIELD'],
  ]){
   const rejected=await send('credit',p,{},wire);
   assert.equal(rejected.status,400);
   assert.deepEqual(await rejected.json(),{status:'ERROR',error});
  }
  assert.equal(await funds(),10000);
  assert.deepEqual(await counts(),{receipts:0,ledger:0,transfers:0});
  const credit=await send('credit',p,{},raw.replace('735','7.35e2'));
  assert.deepEqual(await credit.json(),{status:'OK',roundId:'round-1',winAmount:735,balance:10735});
 });
 await check('blocked account refuses new movements but matching accepted replays remain readable',async()=>{
  await send('debit',body('debit','accepted'));await pool.query("UPDATE sw_rebuild.users SET status='blocked' WHERE id=$1",[uid]);
  for(const action of['debit','credit'])assert.equal((await send(action,body(action,'new-'+action))).status,403);
  assert.equal((await send('debit',body('debit','accepted'))).status,200);assert.equal(await funds(),9900);
 });
 await check('authenticated client balance/status has no ledger/contact/secret fields',async()=>{
  for(const path of['balance','status']){assert.equal((await fetch(base+'/api/wallet/'+path)).status,401);const r=await fetch(base+'/api/wallet/'+path,{headers:{cookie:'sw_session='+token}});assert.equal(r.status,200);assert.deepEqual(await r.json(),{status:'OK',balance:10000});}
 });
 await check('journal and both ledgers are immutable; the schema migration can run twice',async()=>{
  await send('debit',body('debit','immutable'));for(const table of['sw_csa.transactions','sw_csa.ledger_entries','sw_rebuild.ledger'])for(const sql of['DELETE FROM '+table,'TRUNCATE '+table+' CASCADE'])await assert.rejects(pool.query(sql),/IMMUTABLE_FINANCIAL_RECORD/);
  await assert.rejects(pool.query("UPDATE sw_csa.ledger_entries SET amount=1"),/IMMUTABLE_FINANCIAL_RECORD/);await pool.query(migration);assert.equal(await funds(),9900);assert.equal((await counts()).ledger,1);
 });
 await check('raw JSON bytes and signed action are preserved, body limits and compression fail closed',async()=>{
  const p=body('debit','pretty');const raw=JSON.stringify(p,null,2);assert.equal((await send('debit',p,{},raw)).status,200);
  assert.equal((await send('debit',body('debit','oversize'),{},' '.repeat(65537))).status,413);
  assert.equal((await send('debit',p,{'content-encoding':'gzip'})).status,415);assert.equal((await counts()).transfers,1);
 });
 await check('database SQLSTATE and SQL details never escape a failed callback',async()=>{
  const client=await pool.connect();await client.query('BEGIN');await client.query("CREATE FUNCTION sw_csa.reject_private_fixture() RETURNS trigger LANGUAGE plpgsql AS $$BEGIN RAISE EXCEPTION 'private database details';END$$;CREATE TRIGGER fixture_fail BEFORE INSERT ON sw_csa.transactions FOR EACH ROW EXECUTE FUNCTION sw_csa.reject_private_fixture()");await client.query('COMMIT');client.release();
  const r=await send('debit',body('debit','private-failure'));assert.equal(r.status,503);assert.deepEqual(await r.json(),{status:'ERROR',error:'WALLET_UNAVAILABLE'});assert.equal(await funds(),10000);assert.equal((await counts()).transfers,0);
 });
});await mkdir(new URL('./evidence/',import.meta.url),{recursive:true});await writeFile(new URL('./evidence/official-http-results.json',import.meta.url),JSON.stringify({schema:'official-wallet-http-qa-v1',passed:cases.length,cases,productionDatabaseUsed:false,productionWagers:0},null,2)+'\n');}
finally{await new Promise(r=>server.close(r));await pool.end();}
