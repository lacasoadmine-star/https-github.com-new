import test from'node:test';import assert from'node:assert/strict';import{readFile}from'node:fs/promises';import{createHash,randomUUID}from'node:crypto';
import{isolatedDatabase}from'../core-owner-spin-20261210/local-db.mjs';import{createLocalEngine}from'../server/local-engine.mjs';import{retainIssuedWithdrawalAgent}from'../server/payment-scope-wallet-hook.mjs';
test('an issued legacy cash ticket stays bound to its recorded Agent after later deposits change the current address',async()=>{
 const db=await isolatedDatabase('issued_cash'),{pool}=db;const tokens={player:'1'.repeat(64),a:'2'.repeat(64),b:'3'.repeat(64)};
 const request=id=>new Request('https://superwinn.net/api/withdrawals',{headers:{cookie:'sw_session='+tokens[id]}});
 try{
  await pool.query(await readFile(new URL('../server/canonical-bootstrap.sql',import.meta.url),'utf8'));
  await pool.query("ALTER TABLE sw_rebuild.users ADD COLUMN parent_id text;ALTER TABLE sw_rebuild.transfers ADD COLUMN created_at timestamptz DEFAULT now();CREATE TABLE sw_rebuild.agent_payment_settings(user_id text PRIMARY KEY,value jsonb)");
  await pool.query(await readFile(new URL('../server/local-schema.sql',import.meta.url),'utf8'));
  await pool.query("INSERT INTO sw_rebuild.users(id,username,role,status,parent_id)VALUES('player','player','player','active','a'),('a','a','agent','active',NULL),('b','b','agent','active',NULL),('escrow','escrow','system','active',NULL);INSERT INTO sw_rebuild.wallets VALUES('player',100000),('a',0),('b',0),('escrow',0);INSERT INTO sw_rebuild.agent_payment_settings VALUES('a','{\"mode\":\"epos\",\"epos_enabled\":true,\"min_amount\":20000,\"max_amount\":100000000}');INSERT INTO sw_rebuild.transfers(id,sender,recipient,amount,kind,actor)VALUES('first-deposit','a','player',10000,'agent_transfer','a');");
  for(const [id,token]of Object.entries(tokens))await pool.query('INSERT INTO sw_rebuild.sessions VALUES($1,$2,$3)',[createHash('sha256').update(token).digest('hex'),id,Date.now()+3600000]);
  const engine=createLocalEngine({pool,env:{CSA_SECRET:'isolated-issued-ticket-secret'}});
  const ticket=await engine.withdrawal(request('player'),{operation:'request',idempotencyKey:randomUUID(),currency:'ETB',amount:'20000'});assert.equal(ticket.agentId,'a');
  await pool.query("INSERT INTO sw_rebuild.transfers(id,sender,recipient,amount,kind,actor,created_at)VALUES('later-deposit','b','player',10000,'agent_transfer','b',now()+interval '1 second')");
  const settle={operation:'settle',id:ticket.id,code:ticket.withdrawalCode,confirmCashPaid:true};
  await assert.rejects(()=>engine.withdrawal(request('b'),settle),e=>e.code==='WITHDRAWAL_NOT_FOUND');
  await assert.rejects(()=>engine.withdrawal(request('a'),{...settle,confirmCashPaid:false}),e=>e.code==='CASH_PAYMENT_CONFIRMATION_REQUIRED');
  const results=await Promise.all(Array.from({length:8},()=>engine.withdrawal(request('a'),settle)));assert(results.every(r=>r.status==='SETTLED'));
  assert.equal((await pool.query("SELECT balance FROM sw_rebuild.wallets WHERE id='a'")).rows[0].balance,'20000');assert.equal((await pool.query("SELECT balance FROM sw_rebuild.wallets WHERE id='escrow'")).rows[0].balance,'0');
  assert.equal((await pool.query("SELECT count(*)::int n FROM sw_rebuild.transfers WHERE kind='agent_cash_withdrawal'")).rows[0].n,1);
  assert.equal((await pool.query('SELECT transfer_id FROM sw_rebuild.ledger GROUP BY transfer_id HAVING sum(delta)<>0')).rowCount,0);
  assert.throws(()=>retainIssuedWithdrawalAgent('different private source'),/PRIVATE_INPUT_DRIFT/);
 }finally{await db.close();}
});
