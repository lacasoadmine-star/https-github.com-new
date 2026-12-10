// Incident rollback: eligibility configuration only; no wallet or ledger writes.
import {createRequire} from 'node:module';
const {Pool}=createRequire(process.cwd()+'/package.json')('pg');
if (!process.env.DATABASE_URL) throw Error('DATABASE_URL_REQUIRED');
const pool=new Pool({connectionString:process.env.DATABASE_URL,max:1,connectionTimeoutMillis:10000,application_name:'superwin-payment-policy-recovery'});
let client;
try {
 client=await pool.connect();
 await client.query('BEGIN');
 await client.query("SET LOCAL lock_timeout='3000ms'; SET LOCAL statement_timeout='10000ms'");
 const present=await client.query("SELECT to_regclass('sw_payment_scope.settings') IS NOT NULL ready");
 if (present.rows[0].ready) {
  const before=await client.query('SELECT version,active FROM sw_payment_scope.settings WHERE id=1 FOR UPDATE');
  if (before.rowCount!==1 || before.rows[0].version!=='agent-channel-90-v1') throw Error('PAYMENT_SCOPE_VERSION_MISMATCH');
  const result=await client.query("UPDATE sw_payment_scope.settings SET active=false WHERE id=1 AND version='agent-channel-90-v1' RETURNING version,active");
  if (result.rowCount!==1 || result.rows[0].active!==false) throw Error('PAYMENT_POLICY_SUSPENSION_FAILED');
  await client.query('COMMIT');
  console.info(JSON.stringify({event:'payment_rule_suspended',before:before.rows[0],after:result.rows[0],financialWrites:0}));
 } else {
  await client.query('COMMIT');
  console.info(JSON.stringify({event:'payment_rule_absent',financialWrites:0}));
 }
} catch (error) {
 if (client) await client.query('ROLLBACK').catch(()=>{});
 throw error;
} finally {
 client?.release();
 await pool.end();
}
