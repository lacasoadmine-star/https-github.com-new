import{createRequire}from'node:module';import{randomUUID}from'node:crypto';
const require=createRequire(new URL('../server/package.json',import.meta.url));export const pg=require('pg');
export async function isolatedDatabase(label){
 if(process.env.CSA_LOCAL_FINANCE_FIXTURES!=='1')throw Error('LOCAL_FINANCIAL_FIXTURE_OPT_IN_REQUIRED');
 const connectionString=process.env.CSA_QA_DATABASE_URL||'postgres://postgres:csa-local-test-only@127.0.0.1:55432/csa_qa';
 if(!/^postgres:\/\/[^@]+@(?:127\.0\.0\.1|localhost):55432\/csa_qa$/.test(connectionString)||!/^[a-z_]+$/.test(label))throw Error('LOCAL_DISPOSABLE_DATABASE_REQUIRED');
 const admin=new pg.Pool({connectionString,max:1}),name='sw_core_'+label+'_'+randomUUID().replaceAll('-','');await admin.query('CREATE DATABASE '+name);
 const url=new URL(connectionString);url.pathname='/'+name;const pool=new pg.Pool({connectionString:url.href,max:8});
 return{pool,async close(){await pool.end();await admin.query('DROP DATABASE '+name);await admin.end();}};
}
