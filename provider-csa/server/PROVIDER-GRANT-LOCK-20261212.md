# Provider callback / browser grant lock isolation

Base: deployed wallet `602f1573b72f7b0393952fe35090a7b51675b35b`.
Target: existing `superwin-csa-wallet-runtime`; retain its private source loader,
source and QA variables, database, health check, five-second overlap and
ten-second drain. Never apply the unrelated staged environment deletion.

## Failure and correction

The production PostgreSQL log for the wallet's 23:15:47 UTC `55P03` on
11 December names the original browser action query:

```sql
SELECT * FROM sw_csa.play_sessions
WHERE id=$1 AND account_id=$2 AND user_id=$3 AND auth_hash=$4 FOR UPDATE
```

The durable provider callback lookup also locked that same browser grant
`FOR SHARE`, retaining it for the entire financial transaction. Two real
PostgreSQL regressions reproduced both directions of interference: a held
browser grant stopped a signed callback lookup; an in-flight callback stopped
the browser heartbeat update. Both failed with `55P03` before the change.

The optional grant attribution now reads its committed snapshot without a row
lock. The durable Player mapping and active-account rows still use `FOR SHARE`.
Separate regressions prove that account suspension and provider-mapping changes
continue to serialize against financial authorization. Provider HMAC, account
and currency isolation, stable Player ID, original monetary locks, journal,
round attribution, rollback and current-balance replay are unchanged. No
financial work is retried. Existing legacy grant authorization is unchanged.

The production unique index `csa_one_active_play(account_id,user_id) WHERE
state='active'` is valid. Existing round lookup indexes are valid. No database
migration or new index is needed for this correction.

## Validation

- Eight focused PostgreSQL checks pass, including both reproduced lock failures
  and retained suspension/mapping locks.
- Existing callback, session, financial and ledger regressions pass except the
  separate 1,000-Player burst described below. The withdrawal suite passes all
  five checks against the original canonical wallet.
- All nine isolated FastAPI tests, all three frontend builds and wallet
  TypeScript checks pass.
- In the existing blocked-wallet test, 160 waiting deliveries did not prevent
  an unrelated Player completing (158 ms in one local sample, 211 ms in another).

The unchanged public-handler 1,000-Player / 5,000-callback burst fails on this
Cloud computer with both Node 24 and the production Node 22 family. Some
callbacks exhaust their admission/lock budget. This is a capacity limitation
observed in a disposable database, not evidence that production supports that
burst or guarantees every response below 500 ms. The focused SQL correction
does not participate in that public-store test. CI and actual release evidence
must be reported separately; never overwrite the old passing evidence with a
new failing run or describe the entire system as error-free.

The initial production read-only sample had wallet p95 about 97 ms and four
`55P03` errors in an hour. The database audit had 18 connections, no idle
transaction and ten cumulative historical deadlocks. These are bounded
observations, not a reset or a promise of future zero errors.

## Scope preserved and work still distinct

No Player/Agent/Provider Worker assets or dashboard text change in this release.
The currently active Provider is v161, newer than the request's v146 reference.
Its existing removal of the separate Full catalogue is preserved. No production
test account, synthetic balance, wager, withdrawal or historical credit is made.

Official studio wins remain payable in full; the callback does not implement a
secret payout cap, forced win/loss ratio or deposit-based reduction. The existing
provider wire uses integer ETB minor units, HTTP 200 JSON and the original
idempotent ledger; genuine invalid identities/signatures are still refused.

This narrow correction does not introduce a retrospective 90% withdrawal
condition or a new two-Agent restriction. Existing depositor-bound withdrawal
assignment and Owner authorization remain authoritative. Authenticated Lacaso
Owner actions, all paid titles, and a full live mixed-player capacity test are
not established by anonymous health checks or disposable financial fixtures.
