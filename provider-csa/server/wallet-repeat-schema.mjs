// Only the five pinned original bootstrap batches are eligible. Monetary SQL,
// original migration DML and unknown migrations pass through unchanged.
import{createHash}from'node:crypto';
import{paymentPolicyFunction}from'./payment-scope-install.mjs';
export const WALLET_MIGRATION_HASHES=new Set([
 'ff5342963d4894fa5d55c7a040e159cc4474da5a2b86e081a50d7f5d64cdf9c4',
 '8d8a20937485012f0fc635e751ba07653b31d91c57494a8873198c1a711a8a5c',
 'af5489ec9df3bc7b75cc22dbb2acf851ee5cb1bbf8f38e2de982661e80c94d77',
 'e65bb90f2a333494f903a7a785bafb7fa97ff63cb88da0e9e72b00345556804b',
 '68a27196bcb44d1cae164aca2bbe6c9f9de1cb0ed570428d777d325a288c3837'
]);
export function repeatSafeWalletDdl(sql){
 if(typeof sql!=='string'||sql.length>100000||sql.includes('$sw_wallet_ddl_v1$')||sql.includes('$sw_wallet_body_v1$'))throw Error('WALLET_BOOTSTRAP_SQL_REQUIRED');
 const wrap=(condition,statement)=>'DO $sw_wallet_ddl_v1$ BEGIN IF '+condition+' THEN '+statement+' END IF; END $sw_wallet_ddl_v1$;';
 let result=sql.replace(/^CREATE OR REPLACE FUNCTION ([a-z_][a-z0-9_]*\.[a-z_][a-z0-9_]*)\(\) RETURNS trigger LANGUAGE plpgsql( SET search_path=pg_catalog)? AS \$\$([\s\S]*?)\$\$;/gm,(statement,name,config,body)=>{const revised=paymentPolicyFunction(name,body);statement=statement.replace('$$'+body+'$$',()=>'$$'+revised+'$$');body=revised;return wrap(
  "NOT EXISTS(SELECT 1 FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_language l ON l.oid=p.prolang WHERE p.oid=pg_catalog.to_regprocedure('"+name+"()') AND p.pronargs=0 AND p.prorettype='trigger'::regtype AND NOT p.prosecdef AND l.lanname='plpgsql' AND p.prosrc=$sw_wallet_body_v1$"+body+'$sw_wallet_body_v1$ AND '+(config?"p.proconfig=ARRAY['search_path=pg_catalog']::text[]":'p.proconfig IS NULL')+')',statement);});
 result=result.replace(/^DROP TRIGGER IF EXISTS ([a-z_][a-z0-9_]*) ON ([a-z_][a-z0-9_]*\.[a-z_][a-z0-9_]*);\s*CREATE TRIGGER \1 (BEFORE|AFTER) ([A-Z ]+) ON \2 FOR EACH (ROW|STATEMENT) EXECUTE FUNCTION ([a-z_][a-z0-9_]*\.[a-z_][a-z0-9_]*)\(\);/gm,(statement,name,table,when,events,level,fn)=>{
  let type=(level==='ROW'?1:0)+(when==='BEFORE'?2:0);for(const event of events.split(' OR ')){const bit={INSERT:4,DELETE:8,UPDATE:16,TRUNCATE:32}[event];if(!bit)throw Error('WALLET_TRIGGER_EVENT_CHANGED');type+=bit;}
  return wrap("NOT EXISTS(SELECT 1 FROM pg_catalog.pg_trigger t WHERE t.tgrelid=pg_catalog.to_regclass('"+table+"') AND t.tgname='"+name+"' AND NOT t.tgisinternal AND t.tgfoid=pg_catalog.to_regprocedure('"+fn+"()') AND t.tgtype="+type+" AND t.tgenabled='O' AND t.tgnargs=0 AND t.tgqual IS NULL AND cardinality(t.tgattr::smallint[])=0)",statement);
 });
 result=result.replace(/^ALTER TABLE ([a-z_][a-z0-9_]*\.[a-z_][a-z0-9_]*) ADD COLUMN IF NOT EXISTS ([a-z_][a-z0-9_]*) ([^;]+);/gm,(statement,table,column)=>wrap("NOT EXISTS(SELECT 1 FROM pg_catalog.pg_attribute WHERE attrelid=pg_catalog.to_regclass('"+table+"') AND attname='"+column+"' AND attnum>0 AND NOT attisdropped)",statement));
 result=result.replace(/^CREATE (?:UNIQUE )?INDEX IF NOT EXISTS ([a-z_][a-z0-9_]*) ON ([a-z_][a-z0-9_]*)\.[^;]+;/gm,(statement,index,schema)=>wrap("pg_catalog.to_regclass('"+schema+'.'+index+"') IS NULL",statement));
 result=result.replace(/^CREATE TABLE IF NOT EXISTS ([a-z_][a-z0-9_]*\.[a-z_][a-z0-9_]*)\s*\([^;]+\);/gm,(statement,table)=>wrap("pg_catalog.to_regclass('"+table+"') IS NULL",statement));
 result=result.replace(/^CREATE SCHEMA IF NOT EXISTS ([a-z_][a-z0-9_]*);/gm,(statement,schema)=>wrap("NOT EXISTS(SELECT 1 FROM pg_catalog.pg_namespace WHERE nspname='"+schema+"')",statement));
 return result;
}
export function installWalletSchemaGuard(prototype,{hashes=WALLET_MIGRATION_HASHES,log=event=>console.info(JSON.stringify(event))}={}){
 const marker=Symbol.for('superwin.wallet.repeat-schema.v1');if(prototype[marker])return;const original=prototype.query;
 prototype.query=function(statement,...args){
  if(typeof statement==='string'&&statement.length>1000&&statement.includes('CREATE SCHEMA IF NOT EXISTS sw_')){
   const hash=createHash('sha256').update(statement).digest('hex');if(hashes.has(hash)){
    const revised=repeatSafeWalletDdl(statement);log({event:'wallet_repeat_schema_guard',migrationSha256:hash,originalMigrationDmlRetained:true,originalFinancialHandlerRetained:true,prospectivePaymentHooks:true});
    return original.call(this,revised,...args);
   }
  }
  return original.call(this,statement,...args);
 };
 Object.defineProperty(prototype,marker,{value:true});
}
