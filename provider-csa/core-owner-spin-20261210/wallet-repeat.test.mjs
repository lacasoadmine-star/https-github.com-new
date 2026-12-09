import test from'node:test';import assert from'node:assert/strict';import{createHash}from'node:crypto';
import{repeatSafeWalletDdl,installWalletSchemaGuard,WALLET_MIGRATION_HASHES}from'../server/wallet-repeat-schema.mjs';import{isolatedDatabase}from'./local-db.mjs';
const sql=`BEGIN;
CREATE SCHEMA IF NOT EXISTS sw_fixture;
CREATE TABLE IF NOT EXISTS sw_fixture.transactions(id integer PRIMARY KEY,amount bigint NOT NULL);
ALTER TABLE sw_fixture.transactions ADD COLUMN IF NOT EXISTS memo text;
CREATE UNIQUE INDEX IF NOT EXISTS fixture_amount ON sw_fixture.transactions(amount);
CREATE OR REPLACE FUNCTION sw_fixture.immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'FIXTURE_IMMUTABLE';END $$;
DROP TRIGGER IF EXISTS immutable ON sw_fixture.transactions;
CREATE TRIGGER immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON sw_fixture.transactions FOR EACH STATEMENT EXECUTE FUNCTION sw_fixture.immutable();
INSERT INTO sw_fixture.transactions(id,amount)VALUES(1,100)ON CONFLICT DO NOTHING;
COMMIT;
`;
test('repeat wallet bootstrap preserves original DML and avoids locks held by active financial tables',async()=>{
 const isolated=await isolatedDatabase('wallet_boot'),{pool}=isolated;let holder,probe;
 try{
  await pool.query(repeatSafeWalletDdl(sql));
  const before=(await pool.query("SELECT p.prosrc,t.tgtype,t.tgenabled FROM pg_trigger t JOIN pg_proc p ON p.oid=t.tgfoid WHERE t.tgname='immutable' AND t.tgrelid='sw_fixture.transactions'::regclass")).rows;
  const revised=repeatSafeWalletDdl(sql);assert(revised.includes('INSERT INTO sw_fixture.transactions(id,amount)VALUES(1,100)ON CONFLICT DO NOTHING;'));assert.equal(WALLET_MIGRATION_HASHES.size,5);
  holder=await pool.connect();await holder.query('BEGIN;LOCK TABLE sw_fixture.transactions IN ROW EXCLUSIVE MODE');
  probe=await pool.connect();await probe.query("SET lock_timeout='120ms'");await assert.rejects(()=>probe.query(sql),e=>e.code==='55P03');await probe.query('ROLLBACK');
  const at=performance.now();await probe.query(revised);assert(performance.now()-at<1000);
  assert.equal((await pool.query('SELECT count(*)::int n FROM sw_fixture.transactions')).rows[0].n,1);
  assert.deepEqual((await pool.query("SELECT p.prosrc,t.tgtype,t.tgenabled FROM pg_trigger t JOIN pg_proc p ON p.oid=t.tgfoid WHERE t.tgname='immutable' AND t.tgrelid='sw_fixture.transactions'::regclass")).rows,before);
  await holder.query('ROLLBACK');holder.release();holder=null;
  await pool.query("ALTER TABLE sw_fixture.transactions DISABLE TRIGGER immutable;CREATE OR REPLACE FUNCTION sw_fixture.immutable() RETURNS trigger LANGUAGE plpgsql AS $$BEGIN RETURN NULL;END $$;");
  await pool.query(revised);
  assert.deepEqual((await pool.query("SELECT p.prosrc,t.tgtype,t.tgenabled FROM pg_trigger t JOIN pg_proc p ON p.oid=t.tgfoid WHERE t.tgname='immutable' AND t.tgrelid='sw_fixture.transactions'::regclass")).rows,before);
  await assert.rejects(()=>pool.query('UPDATE sw_fixture.transactions SET amount=0'),/FIXTURE_IMMUTABLE/);
 }finally{if(holder){await holder.query('ROLLBACK');holder.release();}probe?.release();await isolated.close();}
});
test('only exact recognized bootstrap strings are changed; financial queries retain object, args, callback and one execution',()=>{
 const calls=[],logs=[],prototype={query(...args){calls.push({self:this,args});return'original-result';}},hash=createHash('sha256').update(sql).digest('hex');
 installWalletSchemaGuard(prototype,{hashes:new Set([hash]),log:e=>logs.push(e)});const client=Object.create(prototype),callback=()=>{},financial={text:'UPDATE original.wallet SET balance=balance+$1 WHERE id=$2',values:[100,'fixture']};
 assert.equal(client.query(financial,callback),'original-result');assert.equal(calls[0].self,client);assert.equal(calls[0].args[0],financial);assert.equal(calls[0].args[1],callback);
 // The production filter ignores short, ordinary SQL and all unknown batches.
 client.query(sql+'-- future drift',callback);assert.equal(calls[1].args[0],sql+'-- future drift');
 const longSql=sql+' '.repeat(1000),longHash=createHash('sha256').update(longSql).digest('hex'),p={query(...args){calls.push({args});return'original-result';}};
 installWalletSchemaGuard(p,{hashes:new Set([longHash]),log:e=>logs.push(e)});p.query(longSql,callback);assert.equal(calls[2].args[0],repeatSafeWalletDdl(longSql));assert.equal(calls[2].args[1],callback);assert.equal(calls.length,3);assert.equal(logs.length,1);
 assert.throws(()=>repeatSafeWalletDdl('DO $sw_wallet_ddl_v1$'),/BOOTSTRAP_SQL_REQUIRED/);
});
