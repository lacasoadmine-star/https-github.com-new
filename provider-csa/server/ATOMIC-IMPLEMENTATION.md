# Nextwin canonical ETB implementation

This is wired into the existing service, original cookie login and original PostgreSQL wallet. `server.js` / `start.mjs` run the compiled Express application. `function-entry.mjs` mounts the official handler, the administrative overview and the local/withdrawal extension. The deployed Docker `node-host.mjs` also retains the existing maintenance, winners and Owner funding routes. The Player and Agent Worker wrappers forward only the exact new routes to this service. The original native game URL/session launcher and its provider-owned results are retained.

## Contracts and currency

Every amount is an integer **ETB minor-unit value**: `100` means `1.00 ETB`. Existing official callbacks retain safe JSON integers. New local/withdrawal amounts and aggregates use decimal integer strings, preserving PostgreSQL bigint precision. `currency` must be `ETB`. Native account status remains lowercase `active`, matching the real schema; `ACTIVE` is not a new database enum. Roles and sessions come from the established `sw_rebuild.users` and `sw_rebuild.sessions`, including existing hashed or raw `sw_session` tokens. No extra email, address or profile field is required by the new routes.

`sw_rebuild.users/wallets/transfers/ledger` remain canonical. Existing `sw_csa.players/transactions/ledger_entries` are the official provider adapter. New `sw_local.requests/rounds/ledger_entries/withdrawals/player_policies` record the separate local execution and withdrawal lifecycle. There is no replacement Player wallet or replicated balance. The existing `house` wallet funds game payouts and the existing `escrow` wallet holds withdrawals. No schema or startup routine mints credit, replays Owner funding or edits an existing game result.

## Mounted routes

| Route | Method / access | Contract |
|---|---|---|
| `/api/official/callback/debit` | POST / provider HMAC | Signed `action`, `playerId` (mapped provider ID), `transactionId`, `roundId`, positive `amount`, `currency` |
| `/api/official/callback/credit` | POST / provider HMAC | Same, with the exact provider payout |
| `/api/official/callback/rollback`, `/cancel` | POST / provider HMAC | Same plus `originalTransactionId`; this alias only reverses an accepted DEBIT |
| `/api/wallet/callback/*` | Existing provider HMAC | Existing named protocol, unchanged including supported credit reversals |
| `/api/csa/wallet` | Existing provider HMAC | Original aggregator wire protocol and HTTP 200 status envelope |
| `/api/local/spin` | POST / active Player | `idempotencyKey`, `currency`, `betAmount` (minor-unit integer string) |
| `/api/local/batch-sim` | POST / active Player or administrator for dry-run | `currency`, `betAmount`, `count`, `dryRun` defaults true; execution requires Player, `dryRun:false`, `idempotencyKey` |
| `/api/local/players/policy-sync` | POST / owner/admin | `policyVersion:"binary-4-96-24-gross-v1"`; no editable odds or Player-specific payout settings |
| `/api/local/metrics` | GET / Player or owner/admin | Player sees own actual local figures; administrators see aggregate traffic |
| `/api/local/session` | GET / original active account | Minimal role and own wallet balance; permits the dashboard to show the correct Player/Agent controls |
| `/api/withdrawals` | POST / original Player or eligible Agent session | Lifecycle below |
| `/api/dashboard/overview?period=day\|month` | GET / owner/admin | Official movements, actual local rounds, withdrawal lifecycle counts and explicitly target-only benchmark |
| `/operations` | GET | English dashboard using real APIs, original account/session required for financial operations |

The new aliases require the action inside the signed body. A path alone is not signed: automatically inserting a missing action would permit debit/credit path substitution. Existing `CSA_KEY_ID` and `CSA_SECRET` are the canonical environment credentials; introducing a second mismatched `HMAC_SECRET` would break the live provider. Headers remain `X-CSA-Key-Id`, `X-CSA-Timestamp`, `X-CSA-Signature`, with HMAC-SHA256 over `timestamp + '.' + exact raw JSON`, timing-safe comparison and a 60-second window. A cookie never authorizes an official callback. No HMAC secret is delivered to the browser.

## Local results and distribution

`computeLocalOutcome` uses `crypto.randomInt(0,100) < 4`. On a win the **gross payout**, including the stake, is `betAmount * 24`. Expected RTP is 96%; a 24x net win plus returned stake would instead be 100% RTP and is not this policy. The Player has a 1 ETB minimum stake; the default configured maximum is 100 ETB. This is a separate clearly named game, never the provider engine or provider brand.

The server commits the round, debit, any payout and immutable receipt inside one transaction. Only committed results reach the dashboard. There are no client-submitted wins, RNG rolls, secret seeds, fake winners, delayed payout queue, or loss counters that force a later win. A server cannot simultaneously offer independent 4% outcomes and guarantee 2–4 wins after a specified sequence of 10/20/30/50 losses. It records the observed loss-gap histogram from committed rounds instead. Ordered database sequence numbers preserve real execution order, including multiple rounds in a single batch. Metrics explicitly identify per-Player versus aggregate traffic.

Before drawing, both wallets are locked in canonical ID order and every possible payout in the requested batch must be funded. A savepoint probe checks all existing database house-reservation guards, then rolls the probe and its trigger effects back before RNG. Thus a pending obligation cannot cause the engine to discard a winning roll and substitute a loss. Available Player funds, safe integer capacity and the maximum house liability are checked before any round is accepted. Insufficient reserves reject the request without an accepted bet. A house account still needs real approved funding through the existing administration system.

Dry simulations make zero wallet/ledger writes and are labeled as simulation. Paid batches contain at most 20 rounds, use the requesting Player's own wallet and commit all-or-nothing. An owner cannot submit paid spins for arbitrary Players. Policy sync records one identical immutable policy version for active Players; it cannot change callback amounts, odds or another Player's session.

## Withdrawal closure

Request body:

```json
{"operation":"request","idempotencyKey":"unique-request-key","currency":"ETB","amount":"50000"}
```

The same Player's real last staff deposit determines the Agent. Current active hierarchy and the Agent's existing EPOS settings and configured min/max are checked. The global range is 200–1,000,000 ETB. A canonical Player-to-escrow transfer, two ledger legs, immutable WITHDRAWAL entry and `PENDING` withdrawal are committed together. Repeated matching keys reserve exactly once; changed payloads get 409. The code is server-generated, owner-bound, never an editable browser address. Codes are derived from a domain-separated HMAC; only their hashes are persisted. Keep a dedicated `WITHDRAWAL_HMAC_SECRET` stable while tickets are pending; when it is absent CSA_SECRET is used. Before rotating the active cash-code secret, settle or refund pending tickets. Refund never requires the old code key.

The eligible Agent who actually handed over cash sends:

```json
{"operation":"settle","id":"withdrawal UUID","code":"player code","confirmCashPaid":true}
```

Only that active Agent can redeem it. The code, original reservation transfer and both original ledger legs are verified. The existing escrow/Agent/Player wallets are locked; escrow moves to the Agent, an immutable SETTLEMENT entry is appended and the row becomes `SETTLED` with `closed_at` and `closing_ledger_entry_id` **in the same transaction**. Concurrent settlement retries pay once. A failed ledger insertion rolls the cash accounting and status back together. Closed rows cannot be reopened or edited.

A Player's `operation:"cancel"` refunds a pending reservation once, adds a ROLLBACK entry and closes it as CANCELLED. A race between settlement and cancellation has only one winner. `operation:"status"` returns the real state and original code only while pending. Tickets expire after 24 hours; expired tickets cannot settle, and the owning Player can cancel/refund them. PENDING is an intentional traceable reservation; it is never mislabeled as a completed cash payout. An initial Player request cannot truthfully assert SETTLED before a payout is confirmed.

Existing numeric/letter cash-code routes and their historical records remain owned by the existing native API. They are not reissued or reinterpreted by this new endpoint. Overview reads both existing native withdrawal status counts and the new lifecycle separately, with no double debit or fabricated historical closure timestamp. The original native screens still use their original routes; `/operations` uses the fully wired new endpoint.

## Reporting

Official credit callbacks are **movements**, not winning-round counts. A provider can send multiple bets/payouts, refunds and partial payouts for one round. The current official ledger has no authoritative round-closed event, so the overview returns `wins:null`, `losses:null`, `settledRounds:null` with `finalOutcomeCountsAvailable:false`. It never invents final official outcomes from callback counts. Actual local rounds are complete immutable records; local win/loss counts are exact by round, with no ledger-leg double-counting. Target figures carry `isTargetOnly:true` and are separate from actual activity.

Official overview amounts use successful `OK` rows, account-scoped joins, gross bets/payouts, refund and reversal totals. Its window is GMT+3 day/month. Net movement figures can be negative when a reversal refers to an earlier period. A dedicated read pool, read-only repeatable-read transaction and short statement/lock deadlines keep reporting off the financial callback pool. Admin cookie authentication and optional independent maintenance proof are checked before returning aggregates. The maintenance HMAC never authorizes a local spin, withdrawal or provider callback, and Worker browser boundaries strip it.

## Running and verification

Production applies only additive `migration.sql` and `local-schema.sql` against the existing tables. Fresh installations use full `schema.sql`. Configure the original active accounts, sessions, house/escrow and Agent EPOS settings through the existing application. The schema creates no money or test accounts.

```bash
npm ci
npm run build
npm run typecheck
node --env-file=.env server.js
```

The included `.env.example` has no real secrets. SQL uses parameterized queries, callbacks keep exact raw bytes and Express refuses oversized or compressed signed bodies. Financial functions use row locks, request advisory locks, unique idempotency keys and bounded transactions. Client-safe errors never contain SQL, DB credentials, ledger internals or RNG rolls. Unknown fields are rejected.

The test suites run actual HTTP requests against actual disposable PostgreSQL on 127.0.0.1:55432 and refuse production database URLs. The browser QA uses the same running Express/pg service at 320/390/1280 pixels; its API responses are not mocked. Fixtures and cash confirmations there are test data, not production wagers or evidence of real cash delivery. See `verify-curl.sh` for real authenticated endpoint commands and `evidence/` for verified results. A guest production browser can verify availability and authentication/signature rejection; it cannot prove an authenticated native paid game or cash payment.
