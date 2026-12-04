# Additive Check.et deposits — prepared candidate, 4 December 2026

This module preserves existing authentication, wallets and ledger tables. It is not activated merely by committing it. Use the existing Node backend and existing PostgreSQL pool; never substitute another database.

Public contract (host may expose an exact same-origin prefix and rewrite internally):
- GET /api/deposits/config returns currency, readiness, reason, supported receiving accounts, and a fresh authenticated verified payer binding when present.
- POST /api/deposits/intents accepts only bank, payer_phone, key.
- POST /api/deposits/intents/:uuid/verify accepts exactly one of sms or reference.
- GET /api/deposits/intents/:uuid reads only the authenticated owner's intent.

Install deposits-schema.sql additively. The separately reviewed Telegram module owns sw_deposits.verified_payers. Configure createDepositStore with the canonical pool and a trustworthy legacyClaimCheck(client,intent) callback. Auto-credit remains disabled unless legacyReady is explicitly true and that callback returns true inside the same transaction after canonical wallet locks. The callback must check historical references and exclude a concurrent older verifier; disabling old public auto-credit handlers may be required. Unknown legacy schema is not evidence that no claim exists.

The Check.et key is a server secret. API host is pinned to api.check.et. Each persisted intent uses a stable client_request_id/Idempotency-Key, strict receiver matching and a thirty-minute maximum age. CBE Birr account_number is the payer phone. A successful HTTP response alone never authorizes credit: completed status, receiver check, full receiver/payer phone, canonical transaction reference, ETB amount and transaction time after intent creation must all match. Missing/masked accounts stay uncredited. A pasted receipt or editable profile phone is not ownership proof.

Only the provider amount is credited. Exact decimal conversion rejects rounding, NaN, exponential input and out-of-range amounts. The settlement reauthenticates the active player, rechecks fresh Telegram proof, serializes intent/reference claims, locks canonical wallets, checks limits, and writes one external-clearing→player deposit, transfer funding, balanced ledger and audit in the same transaction. SQL policy rejection rolls back all legs. Never loosen existing database guards.

Build/readiness integration must explicitly establish that legacy reference claims cannot race the new verifier. No production credit or wager is used for testing.

Tests:
```sh
node --test provider-csa/server/deposits-core.test.mjs provider-csa/server/deposits-handler.test.mjs
DEPOSITS_QA_DATABASE_URL=postgres://postgres:fixture-only@127.0.0.1:55532/deposits_qa DEPOSITS_QA_CONFIRMED=disposable-only node --test provider-csa/server/deposits-postgres.test.mjs
```
PostgreSQL tests require an empty disposable database at the exact loopback target and refuse to overwrite an existing schema. They test twenty concurrent replays, global reference uniqueness, cross-user reads, proof/session invalidation, balanced ledger and rollback on the actual transfer-kind guard.

These tests were authored through GitHub because the selected execution environment is unavailable. They must pass in CI before activation. No live verification, deployment, provider-key validation, or production credit is claimed by this source-only candidate.
