BEGIN;
SELECT pg_advisory_xact_lock(hashtextextended('nextwin-support-v1',0));
CREATE SCHEMA IF NOT EXISTS sw_support;
CREATE TABLE IF NOT EXISTS sw_support.chats(chat_id bigint PRIMARY KEY,language text NOT NULL DEFAULT 'en' CHECK(language IN('en','so')),promotions boolean NOT NULL DEFAULT false,created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS sw_support.campaigns(id uuid PRIMARY KEY,owner_id text NOT NULL REFERENCES sw_rebuild.users(id),message text NOT NULL CHECK(length(message) BETWEEN 1 AND 1500),published_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS sw_support.deliveries(campaign_id uuid REFERENCES sw_support.campaigns(id),user_id text REFERENCES sw_rebuild.users(id),notification_id text NOT NULL UNIQUE REFERENCES sw_rebuild.notifications(id),PRIMARY KEY(campaign_id,user_id));
COMMIT;
