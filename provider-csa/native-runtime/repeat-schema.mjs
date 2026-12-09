// PostgreSQL still takes strong relation locks for many IF NOT EXISTS DDL
// statements. Check the same existence condition in the catalog first, so a
// routine rolling boot does not queue table locks behind active money/auth.
export function repeatSafeNativeDdl(sql){
 if(typeof sql!=='string'||sql.length>100000)throw Error('NATIVE_SCHEMA_REQUIRED');
 const wrap=(condition,statement)=>'DO $sw_existing_ddl$ BEGIN IF '+condition+' THEN '+statement+' END IF; END $sw_existing_ddl$;';
 let result=sql.replace(/^ALTER TABLE ([a-z_][a-z0-9_]*) ADD COLUMN IF NOT EXISTS ([a-z_][a-z0-9_]*) ([^;]+);/gm,(statement,table,column)=>wrap("NOT EXISTS(SELECT 1 FROM pg_catalog.pg_attribute WHERE attrelid=pg_catalog.to_regclass('"+table+"') AND attname='"+column+"' AND attnum>0 AND NOT attisdropped)",statement));
 result=result.replace(/^CREATE (?:UNIQUE )?INDEX IF NOT EXISTS ([a-z_][a-z0-9_]*) ON ([^;]+);/gm,(statement,index)=>wrap("pg_catalog.to_regclass('"+index+"') IS NULL",statement));
 result=result.replace(/^CREATE TABLE IF NOT EXISTS ([a-z_][a-z0-9_]*)\s*\([^;]+\);/gm,(statement,table)=>wrap("pg_catalog.to_regclass('"+table+"') IS NULL",statement));
 return result;
}
export function repairNativeSchemaRuntime(source){
 const anchor='await i.query(e);for(let s of r)';
 if(source.split(anchor).length!==2||source.includes('function swRepeatSafeNativeDdl('))throw Error('NATIVE_SCHEMA_CALL_CHANGED');
 return repeatSafeNativeDdl.toString().replace('repeatSafeNativeDdl(','swRepeatSafeNativeDdl(')+'\n'+source.replace(anchor,'await i.query(swRepeatSafeNativeDdl(e));for(let s of r)');
}
export function repairActivityAlias(source){
 const before='::date::text day,count(*) FILTER';
 if(source.split(before).length!==2)throw Error('NATIVE_ACTIVITY_ALIAS_CHANGED');
 return source.replace(before,'::date::text AS day,count(*) FILTER');
}
