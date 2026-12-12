# Independent game grants for one durable provider Player

The provider Player ID remains the existing account-scoped `zplay_…` value. Keep all historical `nw_s_…` aliases, canonical wallets, receipts, ledger identities and late-settlement lookup rules.

The background `prepareMultiGameIndex(createPool)` runs after application startup on one bounded connection. It uses a nonblocking session advisory lock, a60-second statement budget and5-second lock budget. It only prepares:

```sql
CREATE UNIQUE INDEX CONCURRENTLY csa_one_active_game_v1
ON sw_csa.play_sessions(account_id,user_id,game_id)
WHERE state='active';
```

It checks the exact schema, table, three ordered keys, btree method, unique/ready/valid/live state, lack of expressions or included keys, and exact partial predicate. An existing mismatched/invalid index is reported with a fixed error code; it is not deleted or rebuilt automatically. A held preparation lock returns pending. The preparer never removes the old index or changes grants or money.

Before activation, both the old index and its original pending/open behavior remain. Prepare compatible Wallet/edge replicas and wait for the old replicas to drain. Then an authorized operator can activate separately:

```sql
DROP INDEX CONCURRENTLY sw_csa.csa_one_active_play;
```

Do not wrap either statement in a transaction. The generic Railway create-index tool has no partial-predicate argument and cannot substitute a plain unique index here: historical ended grants can repeat the same game.

Only a validated new index plus absence of the old index enables independent pending/active grants for different games. Same-game replacement keeps its existing semantics. An absent/invalid migration state refuses a launch transition instead of silently ending other games. Explicit logout continues ending that login's grants. Existing heartbeat authentication and60-minute leases remain unchanged.

The original private bootstrap SQL and all five migration hashes are unchanged. The repeated-bootstrap guard skips recreating the legacy single-game index only when the exact replacement is valid. Official signed callbacks still resolve one canonical wallet. Optional grant attribution uses at most two candidates: exactly one match is attributed, ambiguous missing-game callbacks get no invented grant. Late wins and refunds use the original journal.

The original browser heartbeat proposed a one-minute expiry and returned that proposal even when the existing authenticated lease trigger stored a full60-minute expiry. Its same existing UPDATE now returns the actual stored expiry to the browser. This preserves authorization and the original lease trigger, adds no query and prevents an already-authorized game receipt from being shortened to the stale one-minute proposal.

After multiple games are live, rollback cannot safely restore the old unique index until those games naturally drain. Do not mass-end grants, rewind transactions or delete data to force rollback. Retain compatible Wallet/edge code through that transition.
