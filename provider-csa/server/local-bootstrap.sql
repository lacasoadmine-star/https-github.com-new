-- NEW INSTALLATIONS ONLY. Do not run this file against the existing production schema.
-- These are established native columns/tables absent from the compact CSA test bootstrap.
BEGIN;
ALTER TABLE sw_rebuild.users ADD COLUMN IF NOT EXISTS parent_id text REFERENCES sw_rebuild.users(id);
ALTER TABLE sw_rebuild.transfers ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();
CREATE TABLE IF NOT EXISTS sw_rebuild.agent_payment_settings(user_id text PRIMARY KEY REFERENCES sw_rebuild.users(id),value jsonb NOT NULL CHECK(jsonb_typeof(value)='object'));
COMMIT;
