BEGIN;

CREATE TABLE IF NOT EXISTS sw_csa.daily_race_reserve_v1(
 account text PRIMARY KEY, owner_id text NOT NULL, enabled boolean NOT NULL,
 floor_minor bigint NOT NULL CHECK(floor_minor>0),
 starts bigint NOT NULL, revision integer NOT NULL CHECK(revision>0)
);
CREATE TABLE IF NOT EXISTS sw_csa.daily_race_reserve_paid_v1(
 account text NOT NULL, starts bigint NOT NULL, slot int CHECK(slot BETWEEN 1 AND 1000),
 official_minor bigint NOT NULL CHECK(official_minor>0),
 recipient text NOT NULL, owner_id text NOT NULL, amount bigint NOT NULL CHECK(amount BETWEEN 10000 AND 2000000),
 transfer_id text UNIQUE NOT NULL REFERENCES sw_rebuild.transfers(id), game_id text NOT NULL,
 round_id text NOT NULL, paid_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(account,starts,slot),UNIQUE(account,starts,recipient),
 UNIQUE(account,recipient,game_id,round_id)
);
COMMIT;
