// Renew each active game for one hour, bounded by its authenticated login.
// A directly opened studio game cannot send Superwin browser heartbeats.
// Provider-issued game tokens remain owned by the provider.
export const ACTIVE_PLAY_LEASE_SQL=`BEGIN;
SET LOCAL lock_timeout='2000ms';
SET LOCAL statement_timeout='5000ms';
SELECT pg_advisory_xact_lock(hashtextextended('superwin:csa:active-play-lease:v1',0));
CREATE OR REPLACE FUNCTION sw_csa.minimum_active_play_lease_v1() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE at_ms bigint := floor(extract(epoch from clock_timestamp())*1000);
 canonical_expires bigint;
BEGIN
 IF NEW.state<>'active' OR NEW.currency<>'ETB' OR NEW.expires<=at_ms THEN RETURN NEW; END IF;
 IF TG_OP='UPDATE' AND (OLD.state NOT IN ('pending','active') OR OLD.expires<=at_ms) THEN RETURN NEW; END IF;
 SELECT max(s.expires) INTO canonical_expires FROM sw_rebuild.sessions s
 JOIN sw_rebuild.users u ON u.id=s.user_id
 WHERE (s.token=NEW.auth_hash OR encode(sha256(convert_to(s.token,'UTF8')),'hex')=NEW.auth_hash)
 AND s.user_id=NEW.user_id AND s.expires>at_ms
 AND u.role='player' AND u.status='active';
 IF canonical_expires IS NOT NULL THEN
  NEW.expires := least(canonical_expires,at_ms+3600000);
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS csa_active_play_lease_v1 ON sw_csa.play_sessions;
CREATE TRIGGER csa_active_play_lease_v1 BEFORE INSERT OR UPDATE OF expires,state
ON sw_csa.play_sessions FOR EACH ROW EXECUTE FUNCTION sw_csa.minimum_active_play_lease_v1();
UPDATE sw_csa.play_sessions p
SET expires=s.expires
FROM sw_rebuild.sessions s JOIN sw_rebuild.users u ON u.id=s.user_id
WHERE p.state='active' AND p.currency='ETB'
AND (p.auth_hash=s.token OR p.auth_hash=encode(sha256(convert_to(s.token,'UTF8')),'hex')) AND p.user_id=s.user_id
AND p.expires>floor(extract(epoch from clock_timestamp())*1000)
AND s.expires>floor(extract(epoch from clock_timestamp())*1000)
AND u.role='player' AND u.status='active';
COMMIT;`;

// Routine rolling releases need no session-table DDL when this exact lease
// function and trigger are already present. Existing games keep their locks.
async function activePlayLeaseDefinition(client){
 const result=await client.query(`SELECT p.prosrc AS body,p.proconfig AS config,t.tgtype::int AS type,t.tgenabled AS enabled,t.tgnargs::int AS args,t.tgqual::text AS condition,
 ARRAY(SELECT a.attname::text FROM unnest(t.tgattr::smallint[]) WITH ORDINALITY x(attnum,ord) JOIN pg_attribute a ON a.attrelid=t.tgrelid AND a.attnum=x.attnum ORDER BY x.ord) AS columns
 FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace
 JOIN pg_proc p ON p.oid=t.tgfoid JOIN pg_namespace pn ON pn.oid=p.pronamespace JOIN pg_language l ON l.oid=p.prolang
 WHERE n.nspname='sw_csa' AND c.relname='play_sessions' AND t.tgname='csa_active_play_lease_v1' AND NOT t.tgisinternal
 AND pn.nspname='sw_csa' AND p.proname='minimum_active_play_lease_v1' AND p.pronargs=0 AND p.prorettype='trigger'::regtype AND NOT p.prosecdef AND l.lanname='plpgsql'`);
 const r=result.rows[0];
 return result.rows.length===1&&JSON.stringify(r.config)==='["search_path=pg_catalog"]'&&r.type===23&&r.enabled==='O'&&r.args===0&&r.condition===null&&JSON.stringify(r.columns)==='["expires","state"]'?r:null;
}
const currentBody=ACTIVE_PLAY_LEASE_SQL.split('AS $$')[1].split('$$;')[0].trim();
const loginBody=currentBody.replace('least(canonical_expires,at_ms+3600000)','canonical_expires');
const legacyBody=loginBody.replace('NEW.expires := canonical_expires;','NEW.expires := greatest(NEW.expires,least(canonical_expires,at_ms+3600000));');
// The existing trigger does not need to be dropped during a rolling update.
// Replacing its function acquires no lock on the active game-session table,
// and each still-authorized heartbeat extends only its own existing record.
export const ACTIVE_PLAY_FUNCTION_SQL=ACTIVE_PLAY_LEASE_SQL.split('DROP TRIGGER IF EXISTS')[0]+'COMMIT;';
export async function activePlayLeaseIsCurrent(client){
 const definition=await activePlayLeaseDefinition(client);
 return definition?.body.trim()===currentBody;
}
export async function installActivePlayLease(createPool,log=record=>console.info(JSON.stringify(record))){
 const pool=createPool();let client;
 try{
  client=await pool.connect();
  const definition=await activePlayLeaseDefinition(client);
  if(definition?.body.trim()===currentBody){
   log({event:'csa_active_play_lease_current',leasePolicy:'rolling-hour-login-bound',loginBound:true,canonicalSessionRequired:true,sessionTableDdl:false,financialWrites:0});
   return;
  }
  if([loginBody,legacyBody].includes(definition?.body.trim())){
   await client.query(ACTIVE_PLAY_FUNCTION_SQL);
   log({event:'csa_active_play_lease_upgraded',leasePolicy:'rolling-hour-login-bound',loginBound:true,canonicalSessionRequired:true,sessionTableDdl:false,financialWrites:0});
   return;
  }
  // Never replace an unexpected live definition or bulk-edit active grants.
  if(definition)throw Error('CSA_ACTIVE_PLAY_LEASE_DRIFT');
  await client.query(ACTIVE_PLAY_LEASE_SQL);
  log({event:'csa_active_play_lease_installed',leasePolicy:'rolling-hour-login-bound',loginBound:true,canonicalSessionRequired:true,financialWrites:0});
 }catch(error){if(client)await client.query('ROLLBACK').catch(()=>{});throw error;}
 finally{client?.release();await pool.end();}
}

// Direct studio tabs may not run the portal heartbeat. Use only recent
// committed bets on the exact grant. Never take wallet or receipt locks.
export const RENEW_STAKE_SQL=`
 WITH eligible AS (
  SELECT p.id,s.expires FROM sw_csa.transactions t
  JOIN sw_csa.play_sessions p ON p.id=t.play_session_id
   AND p.account_id=t.account_id AND p.user_id=t.user_id
   AND p.game_id=t.game_id AND p.player_id=t.player_id AND p.currency=t.currency
  JOIN sw_rebuild.users u ON u.id=p.user_id AND u.status='active' AND u.role='player'
  JOIN sw_rebuild.sessions s ON s.user_id=p.user_id
   AND (p.auth_hash=s.token OR p.auth_hash=encode(sha256(convert_to(s.token,'UTF8')),'hex'))
  WHERE t.account_id=$1 AND t.transaction_id=$2 AND t.player_id=$3 AND t.game_id=$4
   AND t.created_at BETWEEN now()-interval '30 seconds' AND now()
   AND t.currency='ETB' AND t.movement_type='debit' AND t.result_status='OK'
   AND NOT t.rollback AND t.amount_minor>0 AND p.state='active'
   AND p.expires>floor(extract(epoch from clock_timestamp())*1000)
   AND s.expires>p.expires
  LIMIT 1 FOR UPDATE OF p SKIP LOCKED
 )
 UPDATE sw_csa.play_sessions p SET expires=e.expires
 FROM eligible e WHERE p.id=e.id AND p.state='active' AND p.expires<e.expires`;
export function createStakeRenewal(pool,account,now=Date.now){
 const recent=new Map();
 const pending=new Set();
 return m=>{
  if(pending.size>=8||m.type!=='debit'||m.rollback||!(m.amount>0)||!m.game_id)return;
  const key=JSON.stringify([m.player_id,m.game_id]),at=now();
  if(pending.has(key)||recent.get(key)>at)return;
  pending.add(key);
  void Promise.resolve().then(()=>pool.query(RENEW_STAKE_SQL,[account,m.transaction_id,m.player_id,m.game_id]))
   .then(r=>{
    if(!r.rowCount)return;
    if(recent.size>=4096)recent.delete(recent.keys().next().value);
    recent.set(key,at+25000);
   }).catch(()=>console.warn('csa_stake_renewal_unavailable')).finally(()=>pending.delete(key));
 };
}
