BEGIN;
SELECT pg_advisory_xact_lock(hashtextextended('nextwin-support-v1',0));
CREATE SCHEMA IF NOT EXISTS sw_support;
CREATE TABLE IF NOT EXISTS sw_support.chats(chat_id bigint PRIMARY KEY,language text NOT NULL DEFAULT 'en' CHECK(language IN('en','so')),promotions boolean NOT NULL DEFAULT false,created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS sw_support.campaigns(id uuid PRIMARY KEY,owner_id text NOT NULL REFERENCES sw_rebuild.users(id),message text NOT NULL CHECK(length(message) BETWEEN 1 AND 1500),published_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS sw_support.deliveries(campaign_id uuid REFERENCES sw_support.campaigns(id),user_id text REFERENCES sw_rebuild.users(id),notification_id text NOT NULL UNIQUE REFERENCES sw_rebuild.notifications(id),PRIMARY KEY(campaign_id,user_id));
CREATE TABLE IF NOT EXISTS sw_support.ai_jobs(
 id text PRIMARY KEY,chat_id bigint REFERENCES sw_support.chats(chat_id),question text NOT NULL CHECK(length(question) BETWEEN 1 AND 800),
 language text NOT NULL CHECK(language IN ('en','so')),answer text,lease uuid UNIQUE,
 status text NOT NULL DEFAULT 'QUEUED' CHECK(status IN('QUEUED','RUNNING','READY','SENDING','DONE','UNKNOWN','FAILED')),
 created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS support_job_pending ON sw_support.ai_jobs(created_at) WHERE status IN('QUEUED','RUNNING','READY');
INSERT INTO sw_support.ai_jobs(id,question,language) VALUES('release-check-v1','Where do I find the Games button?','en') ON CONFLICT DO NOTHING;
COMMIT;
