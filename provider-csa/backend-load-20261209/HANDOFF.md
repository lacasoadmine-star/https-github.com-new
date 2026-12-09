# Live backend stability and provider-return recovery — 9 December 2026

The owner asks to correct load/session errors beneath the existing website. Keep one public Player URL, https://superwinn.net/, and the original dashboard, +251/password Login/Register, existing accounts, canonical ETB wallets, provider results and local game rules. Do not add Local/Win/Loss operational text or a second dashboard.

## Live releases

- Wallet: source `01c193dab1e4d6b249e865183fa3174c51910ba2`, branch `fix/backend-load-capacity-20261209`, Railway deployment `84f4968e-7e5c-491c-b454-afb39812bb1d`, SUCCESS. CI `48255789603` passed, including backend tests, three frontend builds and original auth/financial/withdrawal regressions.
- Provider 135: version `8faaf5c3-e022-4789-9d43-51a8b1b0237d`, deployment `ba5f624d-4414-46fb-9691-16a825d7cda0`, 100%, source `75a9dd07b7b2ecf9a58ad7c5aa4c5ec5631101f7`, CI `48254892896` passed. Deploy `releases/backend-stability-20261209` with main `stability-entry.mjs`. All 33 retained Provider 134 modules and dashboard assets are exact; only one narrow entry is added. All 34 uploaded module hashes, 16 bindings, 28 routes, SQLite exports, runtime flags and settings except release annotations passed actual API readback.
- Player 510 and `superwin-player-canonical` 3 remain unchanged, as does native Railway backend deployment `7ff29a61-bc3f-493d-abe7-46292c1d2c80`.

## Actual corrections

Six stalled signed requests for one provider Player could occupy all six money connections and reject another Player. Separate prewarmed movement admission now permits one active callback per verified provider Player ID, 32 pending per key, 20,000 globally and the original one-second waiting budget. Balance reads retain their separate 16-connection queue. The original handler, exact signed bytes, transaction locks, idempotency receipts, current-balance replay and ETB ledger remain authoritative. No monetary retry or coalescing occurs. Actual Express/PostgreSQL fixtures reproduce ERROR at 1,015 ms before and OK at 14 ms after, with reconciled balances, zero net ledger and debit/credit/rollback/conflict checks.

The original native login accepts stored tokens directly or through SHA-256. The prior Play lease trigger recognized only the direct representation. The corrected trigger recognizes both representations for the same active Player and bounds the sixty-minute lease by the original native login. Actual PostgreSQL tests preserve explicit end, expiration, revocation and wrong-Player rejection. Never revive an ended or expired grant to silence an error.

Provider returns in a top-level browser previously left the plain "The game returned to the lobby" document. The new entry sends that browser to the existing `/?view=games`; an embedded return retains its original scoped postMessage. No return initiates end, launch or financial work. Actual live mobile Browser Rendering at 390×844 followed the return to https://superwinn.net/, HTTP200, title Superwin | Player Games, exactly one root and no plain return page. The recovery script URL has revision `return-recovery-20261209-r1` to avoid the old cached script.

Read-only rejection samples distinguish balance and monetary scope, expiration, native login and a game-match boolean without logging an identity, token, balance, contact or payload. Successful samples no longer suppress failure diagnosis for a full minute. Admission rejections log a bounded fixed event before financial work starts.

## Existing storage expanded

The original PostgreSQL volume `f4baf4a4-ab14-4a1f-9e83-9f01dfd6c8c9` grew 500→10,000 MB, READY, observed use 488.194048 MB. PostgreSQL restarted during that resize and is SUCCESS at `ba730935-e0ec-433f-ac42-47c695799266`; do not claim zero downtime. The original web-assets volume `66baa68f-8cd5-4009-9b9a-b4098ae62a26` grew 500→5,000 MB using explicit online resize; its deployment remained unchanged. Volume IDs, mounts, region, alerts and data were retained.

Legacy environment patch and IaC attempts were refused by Railway's combined configuration-size limit. The authenticated dashboard's direct resize operation succeeded. No old inline service start command or credential was rewritten to bypass that limit. Full environment comparison differs only by the two volume sizes, the intended wallet source pin and a platform-generated PostgreSQL vulnerability-update notice armed at 07:19:20 UTC. Its PostgreSQL 18 image remains unchanged. Preserve that platform notice; it was not an authored application update.

Never apply unrelated staged deletion `c6a932e7-c076-43ca-9ebe-8b01d0d14f11`. It remains STAGED with one change. Do not use whole-environment accept-deploy to deploy this service.

## Preserved and unverified

The original private financial runtime is still SHA-256 `52d1cf196dd60ce86208738155c153028e60ab81f18c96d91cb24c8688babaed`, verified at final startup together with its nine isolated contention checks. Build/start/deploy settings and variable names are exact. Do not replace its loader with the public older compiled snapshot. Never replay historic owner funding. The final read-only native withdrawal audit found six pending reservations and zero inconsistencies. No production verification account, wallet, credit, wager, withdrawal, financial-history deletion or external message was created.

Public health is HTTP200/ETB ready, the session guard remains required, and the enabled catalogue remains 8,662. Catalogue membership is not proof that every title renders. Full mixed 20,000-paid-Player capacity and all authenticated per-title launches remain unverified. The earlier 20,000 successful balance-read component burst is not that certification.

Refusals have not been hidden. The post-diagnostic sample still contains 25 `PLAY_SESSION_EXPIRED` events; its sampled signed balance had an ended, expired grant and an inactive native login. Those must reject. Aggregate records cannot uniquely attribute each event to the owner's screenshot. A previously ended page needs a fresh explicit Play from the original dashboard; do not automatically replay an uncertain provider POST.

For a diagnostic-only rollback, wallet source `75a9dd07b7b2ecf9a58ad7c5aa4c5ec5631101f7` retains admission and lease fixes. Provider 134 version `2ec71683-1c38-4c56-b277-180e7922b826` is the previous complete deployment. Preserve private source, money records, namespaces and routes. Never shrink the expanded volumes.

Exact machine-readable evidence: [verification.json](verification.json). Exact deployed Provider module hashes: [provider-manifest.json](provider-manifest.json). PR: https://github.com/lacasoadmine-star/https-github.com-new/pull/60.
