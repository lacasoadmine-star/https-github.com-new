# Backend admission under load — 9 December 2026

This change preserves the one public Player dashboard at https://superwinn.net/. It corrects server admission for signed CasinoSoftwareAggregator monetary callbacks, the existing login-bound Play lease and the top-level provider-return fallback. No dashboard, game mathematics, provider outcome, wallet identifier, financial SQL, withdrawal rule or money amount changes.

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

Five checks pass against explicitly opted-in, newly created loopback fixtures. The database name is unique to the process and is dropped afterward. No production account, wallet, wager, credit or withdrawal is used. CI 48248799583, 48254892896 and final source run 48255789603 passed, including original session/auth, actual Worker, PostgreSQL/HTTP/withdrawal regressions, backend tests and all three frontend builds. Final live releases and limits are recorded in [HANDOFF.md](HANDOFF.md) and [verification.json](verification.json).

## Reported game error and session compatibility

The owner's 10:16 GMT+3 screenshot shows a real provider game followed by "Insufficient funds / Internal Server Error" and a plain return page. During 07:10–07:18 UTC the fixed wallet logs recorded 115 `PLAY_SESSION_EXPIRED` refusals; the sampled balance diagnosis was an ended, expired Play grant with a still-active native login. HTTP requests were returning promptly. These aggregate logs cannot uniquely attribute one refusal to the screenshot's Player, and they do not establish insufficient funds.

The original private login check accepts a stored native token directly or its SHA-256 digest. The prior sixty-minute lease trigger checked only the direct format, so a still-authorized raw-token login could retain the private handler's one-minute Play lease. The trigger and its read-only diagnosis now use the same two formats, same Player, active account and native expiry bound. Actual PostgreSQL checks cover both formats, activation, existing live grants, revocation, wrong Player, explicit end and expiration. Ended or expired grants are never revived.

The retained Provider 134 package is copied byte-for-byte into `releases/backend-stability-20261209`. A narrow new entry wraps only the provider-return HTML/script: a top-level return goes to the original `/?view=games`; a child-frame return keeps the original scoped postMessage. It sends no end, launch or money request. All 33 original modules, all dashboard assets, explicit-exit guards and exports remain exact. The recovery script gets a new URL revision to avoid the old cached fallback.

## Production storage finding

The read-only audit found the existing 500 MB PostgreSQL volume about 97.6% used and the existing 500 MB web-assets volume about 95.5% used. Legacy environment-patch and IaC grow requests were refused because the environment's combined configuration is too large. The authenticated Railway dashboard's direct resize operation succeeded instead. Readback confirms the original PostgreSQL volume is now 10,000 MB and the original web-assets volume 5,000 MB, retaining their IDs, services, mounts and region. PostgreSQL restarted during its resize and is SUCCESS at deployment `ba730935-e0ec-433f-ac42-47c695799266`; this must not be described as zero downtime. The web-assets resize used explicit `onlineResize: true` and its deployment remains unchanged. The unrelated staged service deletion remains unapplied. No legacy start command, credential or financial record was changed to bypass the configuration limit.

The original private financial runtime SHA-256 remains `52d1cf196dd60ce86208738155c153028e60ab81f18c96d91cb24c8688babaed`. Its private bootstrap must remain intact; the public older compiled snapshot must never replace it. Only the existing wallet backend and the narrow Provider return wrapper require deployment. The Player and Agent Workers and served dashboard assets remain unchanged.
