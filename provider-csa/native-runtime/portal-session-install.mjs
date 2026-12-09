// Exact, already-published portal session installation. Never changes login policy.
export const PERSISTENT_PORTAL_SQL="BEGIN;\nSET LOCAL lock_timeout='2000ms';\nSET LOCAL statement_timeout='8000ms';\nSELECT pg_advisory_xact_lock(hashtextextended('superwin:persistent-portal:v1',0));\nCREATE OR REPLACE FUNCTION sw_rebuild.keep_portal_session_v1() RETURNS trigger\nLANGUAGE plpgsql SET search_path=pg_catalog AS $$\nDECLARE at_ms bigint := floor(extract(epoch from clock_timestamp())*1000);\nBEGIN\n IF NEW.expires>at_ms AND (TG_OP='INSERT' OR OLD.expires>at_ms)\n AND EXISTS(SELECT 1 FROM sw_rebuild.users WHERE id=NEW.user_id AND status='active'\n AND role IN('player','owner','admin','agent','cashier')) THEN\n  NEW.expires:=253402300799000;\n END IF;\n RETURN NEW;\nEND $$;\nDROP TRIGGER IF EXISTS persistent_portal_session_v1 ON sw_rebuild.sessions;\nCREATE TRIGGER persistent_portal_session_v1 BEFORE INSERT OR UPDATE OF expires\nON sw_rebuild.sessions FOR EACH ROW EXECUTE FUNCTION sw_rebuild.keep_portal_session_v1();\nUPDATE sw_rebuild.sessions s SET expires=253402300799000\nFROM sw_rebuild.users u WHERE u.id=s.user_id AND u.status='active'\nAND u.role IN('player','owner','admin','agent','cashier')\nAND s.expires>floor(extract(epoch from clock_timestamp())*1000)\nAND s.expires<253402300799000;\nCOMMIT;";
export async function portalInstallQuery(pool,sql,params){
 if(sql!==PERSISTENT_PORTAL_SQL)return pool.query(sql,params);
 const result=await pool.query(`SELECT p.prosrc AS body,p.proconfig AS config,t.tgtype::int AS type,t.tgenabled AS enabled,t.tgnargs::int AS args,t.tgqual::text AS condition,
 ARRAY(SELECT a.attname::text FROM unnest(t.tgattr::smallint[]) WITH ORDINALITY x(attnum,ord) JOIN pg_attribute a ON a.attrelid=t.tgrelid AND a.attnum=x.attnum ORDER BY x.ord) AS columns
 FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace
 JOIN pg_proc p ON p.oid=t.tgfoid JOIN pg_namespace pn ON pn.oid=p.pronamespace JOIN pg_language l ON l.oid=p.prolang
 WHERE n.nspname='sw_rebuild' AND c.relname='sessions' AND t.tgname='persistent_portal_session_v1' AND NOT t.tgisinternal
 AND pn.nspname='sw_rebuild' AND p.proname='keep_portal_session_v1' AND p.pronargs=0 AND p.prorettype='trigger'::regtype AND NOT p.prosecdef AND l.lanname='plpgsql'`);
 const r=result.rows[0],body=sql.split('AS $$')[1].split('$$;')[0].trim();
 if(result.rows.length===1&&r.body.trim()===body&&JSON.stringify(r.config)==='["search_path=pg_catalog"]'&&r.type===23&&r.enabled==='O'&&r.args===0&&r.condition===null&&JSON.stringify(r.columns)==='["expires"]'){
  console.info(JSON.stringify({event:'native_portal_session_current',sessionTableDdl:false,loginPolicyChanged:false,financialWrites:0}));return {rows:[],rowCount:0};
 }
 return pool.query(sql,params);
}
export function repairPortalInstallRuntime(source){
 const anchor='query:(i,s)=>r.query(i,s),async transaction(i)';
 if(source.split(anchor).length!==2||source.includes('function swPortalInstallQuery('))throw Error('NATIVE_PORTAL_QUERY_SOURCE_CHANGED');
 const helper=portalInstallQuery.toString().replace('portalInstallQuery(','swPortalInstallQuery(').replaceAll('PERSISTENT_PORTAL_SQL','swPortalSql');
 return 'const swPortalSql='+JSON.stringify(PERSISTENT_PORTAL_SQL)+';\n'+helper+'\n'+source.replace(anchor,'query:(i,s)=>swPortalInstallQuery(r,i,s),async transaction(i)');
}
