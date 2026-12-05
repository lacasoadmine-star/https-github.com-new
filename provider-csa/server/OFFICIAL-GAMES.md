# OFFICIAL GAMES API — WALLET, CALLBACK & LEDGER ENGINE

Official callbacks settle signed provider amounts against the existing canonical ETB wallet. They never choose or alter provider outcomes or multipliers. The explicitly separate LOCAL_ATOMIC game uses server-side cryptographic RNG under its disclosed 4% / 24x gross policy, with separate immutable records and observed metrics. It cannot intercept official results. See ATOMIC-IMPLEMENTATION.md for the mounted local game, live dashboard and confirmed-cash withdrawal lifecycle.

## Run

Node 22+, PostgreSQL 16+. `npm ci && npm run build && npm run typecheck`. Copy `.env.example` to an untracked `.env`, configure actual server credentials, then `node --env-file=.env start.mjs`. Production uses the included Dockerfile and retains the original `node-host.mjs` support routes. No API key, database URL or HMAC secret belongs in frontend code. `CSA_SECRET` is the existing provider HMAC secret; do not introduce a second `HMAC_SECRET` with a different value.

For a brand-new empty database, apply `schema.sql`, which combines canonical-bootstrap.sql, migration.sql, local-bootstrap.sql and local-schema.sql. Existing production applies migration.sql and the additive local-schema.sql to the original `sw_rebuild` wallet; it refuses initialization if the original tables are missing. No schema file seeds money or creates a second wallet. Configure the established system/house account and approved reserve through the existing administration mechanism before accepting paid games. No credit task is replayed by this change.

All amounts, balances and winAmount values are safe integer **ETB minor units**, not floating-point birr: `100 = 1.00 ETB`. The database stores bigint. The browser formats minor units once. A provider stake of 100 is representable; the provider controls its own playable stake ladder.

## One route contract

| Method/path | Contract |
|---|---|
| POST `/api/wallet/callback/debit` | Strict signed debit |
| POST `/api/wallet/callback/credit` | Strict signed official payout, including standalone provider bonuses |
| POST `/api/wallet/callback/rollback` | Strict signed reversal referencing a successful original |
| POST `/api/wallet/callback/cancel` | Alias for the same rollback pipeline |
| GET `/api/wallet/balance`, `/api/wallet/status` | Original active Player cookie session; only status/balance |
| POST `/api/csa/wallet` | Existing aggregator's official snake_case dispatcher and required HTTP-200 response protocol |
| GET/POST `/api/csa/session` | Existing authenticated, account-scoped Player identity bridge used for official game launch; never trusts a browser-supplied canonical user ID |
| GET `/health` | Minimal service readiness; no credentials or ledger data |

Strict request example:

```json
{"action":"debit","userId":"zplay_PROVIDER_SCOPED_PLAYER_ID","currency":"ETB","amount":100,"transactionId":"provider-tx-001","roundId":"provider-round-001"}
```

`userId` is the provider-scoped identity returned by the existing authenticated session bridge, mapped to the original canonical Player/wallet. It is not an arbitrary account number. Required action must match the endpoint; cancel normalizes to rollback. Optional gameId/reason remain provider metadata, never outcome inputs. Unknown fields are rejected. Rollback additionally requires `originalTransactionId`; same provider/user/currency/round/amount must match an original successful non-rollback movement. Its direction is inverted from the original record. Missing originals are rejected; no guessed refund. One successful reversal per original is enforced in PostgreSQL. Already applied original receipts stay replayable after reversal; they never run again.

Success returns exactly `{status,roundId,winAmount,balance}`. winAmount is the actual signed credit amount or zero for a debit/rollback. It is not a WIN/LOSS classification: multiple provider credit legs may exist in one round. Authenticated balance/status returns only `{status,balance}`. Errors contain a stable safe error code. No signatures, tokens, contacts, internal SQL, ledger IDs, fingerprints or metadata are returned by these client routes.

Named routes use HTTP 200 for success; 400 for invalid JSON/schema/action/ETB/amount, 401 for invalid signature/timestamp, 403 for inactive Player, 404 for unknown Player, 409 for insufficient funds/idempotency or rollback-reference conflict, 413 for oversized body, 415 for compressed body, 503 for unavailable database/reserve/deadline. Unknown route 404, wrong method 405.

The existing aggregator mandates POST `/api/csa/wallet` with `type`, `player_id`, `transaction_id`, `round_id`, `game_id`, `amount`, `currency`, `rollback`, `reason`; it requires HTTP 200 with `OK`, `INSUFFICIENT_FUNDS` or `ERROR`. It shares the exact signature verifier, canonical mapping, locks, transfer and journal. Its documented zero-value free-spin acknowledgement produces no financial ledger movement. Historical/legacy callbacks may omit round_id, so only legacy records allow a null round. Strict new callbacks always require roundId and positive amounts. Preserving this explicit wire adapter prevents breaking the existing provider while imposing the requested strict new contract. No fabricated round IDs or historical balance changes are used to conceal that distinction.

## Verification and accounting

Header names: `X-CSA-Key-Id`, `X-CSA-Timestamp` (Unix seconds), `X-CSA-Signature` (64 hex characters). Signature is HMAC-SHA256 over `timestamp + '.' + exact raw UTF-8 request body`, using the existing CSA_SECRET. The key and signature use timing-safe comparison. Timestamp must be within 60 seconds in either direction; retries need a fresh signed timestamp. Signing action in the strict body and validating it against the route prevents moving a captured debit signature to the credit URL. TLS is required at the edge. No browser cookie can authorize a callback and no callback key can log a Player in. Express never parses or inflates signed JSON before verification.

PostgreSQL transactions take deterministic advisory locks for provider transaction IDs and reversal parent IDs; original account/mapping rows are locked FOR SHARE and both canonical Player/house wallets are locked in ID order FOR UPDATE. Atomic conditional updates plus balanced double-entry transfer, immutable receipt and immutable ledger entry commit together. On failure everything rolls back. Reserve insufficiency does not create money. All **new** movements require an active Player/provider mapping; already recorded matching replays remain readable after a block. Operationally, unblock an account before settling a genuinely new outstanding payout; never override a signed payout amount.

Idempotency is stronger than action-scoped keys: UNIQUE `(account_id,transaction_id)` across every action and route. Ledger `idempotency_key` is the collision-safe `csa:` plus JSON array of provider account and transaction ID, UNIQUE. Matching semantic payload replays return the stored status with the **current** locked wallet balance; they do not create another receipt/transfer/ledger entry. Conflicting amount/action/round/Player/metadata is rejected. Insufficient-funds receipts are idempotent too: crediting the Player later does not turn the old failed debit into a new bet.

`sw_csa.ledger_entries` includes every requested audit column and references the canonical transfer and provider receipt. Positive rejected debits are recorded without a transfer. Safe metadata contains only direction/protocol/providerRollback. Existing positive provider records are backfilled with their actual IDs, timestamps and mathematical before/after balances; no wallet is changed. Existing zero-value acknowledgements remain immutable receipts without zero-value financial entries. UPDATE, DELETE and TRUNCATE triggers reject changes to provider receipts and both ledgers. Reversals append records. Use a migration owner only for deployment; grant the runtime only SELECT/INSERT on the provider journal/ledger, SELECT/INSERT/UPDATE on Player mappings and existing required canonical wallet operations. Database superusers can always alter schema: do not give administrative credentials to the frontend or normal operators.

## Verification

Run disposable PostgreSQL on localhost:55432 with database csa_qa and password csa-local-test-only. Both real-database suites refuse any other database URL. They recreate only these disposable schemas, so run them sequentially:

```bash
npm ci
npm run build
npm run typecheck
node --test postgres.test.mjs
node --test official-http.test.mjs
```

`official-http.test.mjs` starts actual Express HTTP, signs callbacks, checks concurrency, insufficient funds, matching/conflicting retries, provider payouts, rollback/cancel, invalid HMAC/key/timestamps, strict validation, original session authentication, immutable SQL and raw-body limits. It uses actual PostgreSQL transactions, not an in-memory wallet. Historical tests additionally cover legacy zero acknowledgements, original phone-only identity and transaction abort/deadline behavior.

`callback-curl.mjs` executes curl without putting secrets in process arguments or interpolating a shell. On an **owned disposable fixture** only, export CSA_CALLBACK_TEST_BASE, CSA_TEST_PLAYER_ID, CSA_KEY_ID, CSA_SECRET and CSA_ALLOW_TEST_MUTATIONS=owned-disposable-fixture, then:

```bash
node callback-curl.mjs debit curl-debit 100
node callback-curl.mjs debit curl-debit 100        # idempotent duplicate
node callback-curl.mjs debit curl-insufficient 9007199254740991
node callback-curl.mjs credit curl-credit 250
node callback-curl.mjs rollback curl-rollback 100 curl-debit
node callback-curl.mjs cancel curl-cancel 250 curl-credit
CSA_TEST_INVALID_HMAC=true node callback-curl.mjs debit invalid-signature 100
```

Public live rejection/readiness checks do not place bets, create payouts, simulate a payment, or prove authenticated native game rendering. Those claims require separately observed real provider/session results.
