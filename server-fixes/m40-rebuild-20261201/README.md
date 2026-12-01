# Multi Hot40 additive server source

New identity: `ssg72_multi_hot_40_v1`. This does not alias `fresh_multihot40` or change Habesha, old/native MH5/Foxy, existing receipts, accounts or balances.

The public M40 reference supplies five reels, four rows, forty exact lines, eight symbols, the paytable and wheel values1–5. The probability law is independently authored: five uniformly sampled24-stop strips with counts4/3/3/3/3/3/3/2, and wheel weights6/5/4/2/1. Its exact theoretical return is `4333085/4478976` (96.7427599523%). The initially suggested3/3/4/5/6 wheel would return143.597267% and is explicitly rejected in the audit. These probabilities are not provider observations or a provider RNG/RTP claim.

`model.json` pins the full strips, line paths, rules, bet ladder and math identity. The local ETB stake policy explicitly adopts the observed numeric demo ladder0.40–100.00, without claiming a currency conversion. Every stake divides exactly across40 lines. CSPRNG stop/wheel selection uses bounded masked rejection sampling; there is no entropy fallback or client-selected outcome.

## API

- `GET /api/slots/games/ssg72_multi_hot_40_v1` returns the pinned public model and the actual per-title release gate.
- `GET /api/slots/state/ssg72_multi_hot_40_v1` returns authenticated ETB balance, `sessionGuard`, current three math pins, model, latest round, merged active-game owner, available stakes and current gamble eligibility. `round.lastGamble` is the immutable latest accepted canonical action receipt for that parent, or null; reload never reconstructs a result from the current stake.
- `POST /api/slots/spin`: `{gameId, bet, roundToken, sessionGuard, mathVersion, engineVersion, mathSha256, replayOnly?}`.
- `POST /api/slots/gamble`: `{gameId, roundId, roundToken, choice, expectedAttempt, expectedStake, sessionGuard, mathVersion, engineVersion, mathSha256, replayOnly?}`. Choice is`RED`/`BLACK`; at most five attempts, maximum500.00 ETB stake, ten-minute/latest-shared-round eligibility.

Keep the original machine-session ID for the existing browser journal and `X-Zplay-Machine-Session` header. The new state response's `sessionGuard` is a separate server/canonical-account binding. Their namespaces intentionally differ. Do not substitute one for the other.

SPIN atomically debits the stake and credits the full accepted win, preserving PR25 settled-credit semantics. TAKE only completes presentation; there is no new collection transfer. X2 atomically debits the already credited eligible win and credits its independently sampled equal-color payout. Receipts contain the complete PR25 grid/stops/stages/lines, top-level settlement amounts and wallet receipt; X2 includes `cardColor`, `attempt`, `maxAttempts`, `stake`, `payout` and `balanceAfter`.

## Existing host attachment

`createM40Binding` requires the final current reservation-aware callbacks and the existing `requested90.guardLegacy` / `guardLegacyAction`. It writes only the existing canonical transfer/paired-ledger and `sw_nine`/`sw_rebuild` round/action tables. It adds no account, schema, wallet or migration. Replay precedes new-wager release/model checks, while fingerprints and stored receipt integrity remain enforced.

`runtime-transform.mjs` adds only this identity's catalogue/state/SPIN/X2 dispatch within the retained authentication, rate, origin, JSON and size guards. The original settlement/action bodies and retained Burn simulation attachment remain unchanged in the checked local candidate. Default release gates are closed.

`build-public-host.mjs` produces the public-only three-module artifact and pure transform. `prepare-outer-wrapper.mjs` accepts an exact immutable repository URL plus byte/SHA pins, preserves the complete current private outer archive, and inserts its artifact fetch before the existing module writer. Its five-second bounded M40 fetch, integrity checks, pure transform and three module writes are isolated in a guarded phase. Failure restores the exact old runtime, removes only newly created M40 files (or restores their prior bytes), then continues the original boot. Other modules remain unchanged.

The runtime uses a guarded dynamic import for M40. A missing module, absent final reservation facade, invalid binding or constructor exception installs a disabled fallback: the catalogue is the original array, M40 handles no actions, M40 state is503, and health reports M40 disabled. Existing legacy/new90/Burn handlers remain available. Strict M40 model/session/settlement guards are unchanged. Save the generated outer wrapper locally; never commit its private archive. Neither builder deploys or boots the server.

## Verification

Run `npm test` for37 focused checks, including injected network/pin/module-write/transform/import/constructor failures that preserve healthy legacy boot and disable M40. `npm run test:postgres` additionally requires `M40_TEST_CREATE_DATABASE=disposable-database-only`, `M40_TEST_DATABASE_URL` pointing to a loopback`/postgres` admin database, and `M40_TEST_NODE_MODULES` locating an installed`pg` client. It creates/drops its own random database and tests the exact retained canonical SQL callbacks with the pinned actual requested90 runtime's reservation facade and ownership guard. Ten PostgreSQL checks passed, including twelve real wallet-lock contenders, SQL-trigger rollback after financial writes, and exact accepted-gamble restoration after a loss.

`test/qa-server.mjs --qa --port 8771 --origin http://127.0.0.1:3000` uses the same disposable host, one fictional ETB account, and the actual CSPRNG law. It listens only on loopback. `/__qa__/ledger` is read-only fixture evidence. Its accounts and balance are never production accounts or credit.

An explicit local `--resume-fixture` handoff can reconnect only a validated synthetic fixture database/account/cookie. It preserves existing financial rows and may renew that fictional session's expiry. A resumed database is not dropped by this new process; remove its disposable Docker container when QA is finished.
