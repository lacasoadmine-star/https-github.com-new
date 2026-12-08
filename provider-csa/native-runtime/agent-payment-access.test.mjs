import test from 'node:test';
import assert from 'node:assert/strict';
import {swStaffPaymentLookup,prepareAgentPaymentAccessSource} from './agent-payment-access.mjs';
const {PGlite}=await import(process.env.SUPERWIN_PGLITE||'@electric-sql/pglite');
const staff={id:'staff',role:'agent',status:'active'};

test('payment lookup supports four identifiers, preserves staff authorization and never returns contacts',async()=>{
 const db=new PGlite();
 await db.exec("CREATE TABLE users(id text PRIMARY KEY,public_id bigint,username text,name text,role text,status text,email text,phone text,parent_id text);CREATE TABLE withdrawals(user_id text,agent_id text,created_at timestamptz,method text);");
 const insert=async(id,publicId,username,email,phone,status='active',role='player')=>db.query('INSERT INTO users VALUES($1,$2,$3,$4,$5,$6,$7,$8,NULL)',[id,publicId,username,username,role,status,email,phone]);
 await insert('p1',100501,'QA_Player','qa-player@example.test','+251 900 111 222');
 await insert('p2',100502,'QA_Local','qa-local@example.test','0900333444');
 await insert('p3',100503,'QA_Blocked','blocked@example.test','0900555666','blocked');
 await insert('staff',100100,'QA_Agent','agent@example.test','0900777888','active','agent');
 for(const q of ['100501','qa_player','QA-PLAYER@EXAMPLE.TEST','+251900111222','0900111222','900111222']){
  const result=await swStaffPaymentLookup(db,staff,q);
  assert.equal(result.id,'p1');assert.equal(result.currency,'ETB');assert.deepEqual(result.withdrawal_agent_ids,[]);
  assert.equal('email' in result,false);assert.equal('phone' in result,false);
 }
 assert.equal((await swStaffPaymentLookup(db,staff,'+251900333444')).id,'p2');
 for(const actor of [{role:'player',status:'active'},{role:'agent',status:'blocked'},{role:'admin',status:'active'},null]){
  let queried=false;await assert.rejects(swStaffPaymentLookup({query:()=>{queried=true;}},actor,'100501'),e=>e.status===403);assert.equal(queried,false);
 }
 await assert.rejects(swStaffPaymentLookup(db,staff,'100503'),e=>e.status===403);
 await assert.rejects(swStaffPaymentLookup(db,staff,'agent@example.test'),e=>e.status===404);
 await insert('p4',100504,'QA_Duplicate','QA-PLAYER@example.test','0900111222');
 await assert.rejects(swStaffPaymentLookup(db,staff,'qa-player@example.test'),e=>e.status===404);
 await assert.rejects(swStaffPaymentLookup(db,staff,'0900111222'),e=>e.status===404);
 await assert.rejects(swStaffPaymentLookup(db,staff,"';DROP TABLE users;--"),e=>e.status===404);
 assert.equal((await db.query('SELECT count(*)::int n FROM users')).rows[0].n,5);
 await assert.rejects(swStaffPaymentLookup(db,staff,'x'.repeat(101)),e=>e.status===422);
 assert.throws(()=>prepareAgentPaymentAccessSource('unrelated runtime'),/DRIFT/);
 await db.close();
});
