# CSA wallet on the existing Superwin ledger

This additive adapter mounts only `/api/csa/wallet` and `/api/csa/session` around the final existing slots fetch handler. It uses that service's existing PostgreSQL pool, `sw_rebuild.sessions`, `users`, `wallets`, `transfers` and `ledger`. It creates no wallet or balance. Its new mapping and idempotency tables live in `sw_csa`; old game records and models stay in their existing handlers.

Provider callbacks authenticate the exact raw bytes using HMAC-SHA256 and the documented account/timestamp headers. Both past and future timestamp drift are limited to60seconds. Movement amounts are nonnegative safe integer ETB minor units. Unknown reasons, standalone credits, zero amounts and both rollback directions are supported. Each account/transaction pair is serialized and journalled atomically with its balanced canonical transfer. An applied replay returns the current wallet balance. A conflicting replay rejects. A refused debit remains refused on retry. New debits require an active mapped player; already accepted replays and valid outstanding credits can settle after a block.

Callback bodies are limited to64KiB. Pool acquisition is bounded to1second and transaction work to6seconds. Exceeding the transaction deadline destroys that connection, so PostgreSQL rolls back unfinished work; a commit with a lost answer is recovered through the same journal. The signed callback returns HTTP200 with `OK`, `INSUFFICIENT_FUNDS` or `ERROR`. Private details, payloads, credentials and contacts are not logged.

The profile route uses the exact existing Player session cookie and requires the established Player origin for POST. It reads actual stored contact information or authenticated submitted contact fields; it never invents email/phone values. POST registers an account-scoped provider player mapping without moving money. Missing required contact information returns422.

## Verification

```sh
node --test provider-csa/server/*.test.mjs
```

35 checks pass, including19 cases on a real disposable PostgreSQL16 instance. The fixture runs only against the loopback `csa_qa` database on port55432 and rejects other database targets. Tests cover20simultaneous retries,20distinct concurrent debits, balanced ledger legs, transactional rollback, signature/body boundaries, pool/transaction deadlines, changed sessions/contacts, blocked accounts, standalone credits and old-route delegation. No production database or provider wager is used.

`evidence/postgres-results.json` records the actual PostgreSQL cases. `release/csa-wallet-r1.mjs` is built from this source with `node provider-csa/server/build-release.mjs`. Its current immutable pin is in `release/pin.json`. The installer keeps the original handler serving if only CSA configuration or initialization fails.

## Runtime package

The current private Function source is not committed. The builder requires its exact97,181byte baseline SHA-256 and adds one hash-pinned public artifact fetch and a narrow final-fetch wrapper. Every preceding M20, Super Wilds, Burn simulation and M40 bootstrap remains byte-restorable. No new local mathematics are dispatched through the provider adapter.

After publishing this reviewed module at an immutable GitHub commit:

```sh
node provider-csa/server/build-function.mjs \
  /absolute/private/current-function.tsx \
  https://raw.githubusercontent.com/lacasoadmine-star/https-github.com-new/COMMIT/provider-csa/server/release/csa-wallet-r1.mjs \
  /absolute/private/csa-candidate
```

The all-zero commit used by the local dry-run is a size/syntax fixture and must never be deployed. The dry-run wrapper is98,265bytes; its base64 argument is131,020bytes. The actual commit must be substituted and its exact readback verified before deployment. The candidate preserves the existing service, database and original fetch path. The runtime installer reads only server variables `CSA_KEY_ID`, `CSA_SECRET` and `PLAYER_ORIGIN`. No real secrets are in these sources.
