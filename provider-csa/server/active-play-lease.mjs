// Extend only an already-authorized, still-live active Play record. Pending,
// ended and expired records are not renewed. No wallet or ledger is written.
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
  NEW.expires := greatest(NEW.expires,least(canonical_expires,at_ms+3600000));
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS csa_active_play_lease_v1 ON sw_csa.play_sessions;
CREATE TRIGGER csa_active_play_lease_v1 BEFORE INSERT OR UPDATE OF expires,state
ON sw_csa.play_sessions FOR EACH ROW EXECUTE FUNCTION sw_csa.minimum_active_play_lease_v1();
UPDATE sw_csa.play_sessions p
SET expires=greatest(p.expires,least(s.expires,floor(extract(epoch from clock_timestamp())*1000)+3600000))
FROM sw_rebuild.sessions s JOIN sw_rebuild.users u ON u.id=s.user_id
WHERE p.state='active' AND p.currency='ETB'
AND (p.auth_hash=s.token OR p.auth_hash=encode(sha256(convert_to(s.token,'UTF8')),'hex')) AND p.user_id=s.user_id
AND p.expires>floor(extract(epoch from clock_timestamp())*1000)
AND s.expires>floor(extract(epoch from clock_timestamp())*1000)
AND u.role='player' AND u.status='active';
COMMIT;`;

export async function installActivePlayLease(createPool,log=record=>console.info(JSON.stringify(record))){
 const pool=createPool();let client;
 try{
  client=await pool.connect();
  await client.query(ACTIVE_PLAY_LEASE_SQL);
  log({event:'csa_active_play_lease_installed',leaseMs:3600000,canonicalSessionRequired:true,financialWrites:0});
 }catch(error){if(client)await client.query('ROLLBACK').catch(()=>{});throw error;}
 finally{client?.release();await pool.end();}
}
