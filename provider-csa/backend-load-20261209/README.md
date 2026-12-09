# Backend admission under load — 9 December 2026

This change preserves the one public Player dashboard at https://superwinn.net/. It changes only server admission for signed CasinoSoftwareAggregator monetary callbacks. No dashboard, game mathematics, provider outcome, session, wallet identifier, financial SQL, withdrawal rule or money amount changes.

## Reproduced fault and correction

On actual Express and disposable PostgreSQL, six callbacks for Player A waited on A's locked wallet and occupied all six original callback connections. An unrelated signed debit for Player B then returned `ERROR` with `CALLBACK_POOL_BUSY` after 1,015 ms.

Verified debit/credit callbacks now use their own six-connection pool, admitted by verified provider player ID with at most one active callback per Player. Each Player may queue 32 requests within the original one-second acquisition budget. The global pending bound is 20,000. Balance callbacks retain their separate 16-connection fair queue. The movement pool is prewarmed before listening. The original callback receives the exact signed bytes, context and response contract; every movement executes separately with its original database locks, transaction and idempotency receipt. There is no monetary retry or coalescing. A queue refusal begins no financial work and returns the original provider `HTTP 200 / ERROR` contract.

The corrected fixture observes only one blocked connection for A. B succeeds in 14 ms. All six A debits then settle once; a B debit replay does not debit twice; credits, rollback credit, current-balance replay and cross-Player transaction conflict follow the original handler. Canonical wallet totals and balanced ledger reconcile. This is a component regression, not a guarantee for every production outage or 20,000 simultaneous paid games.

## Verification

```sh
CSA_LOCAL_FINANCE_FIXTURES=1 node --test \
  provider-csa/backend-load-20261209/movement-isolation.test.mjs \
  provider-csa/backend-load-20261209/movement-wire.test.mjs
```

Five checks pass against explicitly opted-in, newly created loopback fixtures. The database name is unique to the process and is dropped afterward. No production account, wallet, wager, credit or withdrawal is used. The CI workflow also requires original session/auth, actual Worker, PostgreSQL/HTTP/withdrawal regressions, backend tests and all three frontend builds.

## Production storage finding

The read-only audit found the existing 500 MB PostgreSQL volume about 97.6% used and the existing 500 MB web-assets volume about 95.5% used. A scoped online grow request was refused by Railway because this legacy environment's combined configuration is too large. No resize has been claimed from that acknowledgement. The unrelated staged service deletion must remain unapplied. Storage work must preserve these existing volume IDs, data, services, mounts, region and credentials.

The original private financial runtime SHA-256 remains `52d1cf196dd60ce86208738155c153028e60ab81f18c96d91cb24c8688babaed`. Its private bootstrap must remain intact; the public older compiled snapshot must never replace it. The Player/Provider/Agent Workers and served dashboard assets require no deployment for this correction.
