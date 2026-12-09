# Superwin live session, provider and ETB wallet release — 9 December 2026

The verified changes are deployed and saved on `fix/csa-session-ledger-20261209`, with [PR 58](https://github.com/lacasoadmine-star/https-github.com-new/pull/58). The public Player address is **https://superwinn.net/**. All four old public Player entries reach that address and one visible dashboard. The original phone/password Login/Register, account records, canonical ETB wallets and financial ledger remain authoritative. The original checkout was preserved; work used `/workspace/superwin-csa-fix`.

**Full acceptance is incomplete.** Correct routes for 11,913 retained games are verified, but the provider account lists 8,662; 3,251 retained IDs are absent. No authenticated paid game was rendered during this run. An isolated paced 20,000-request balance test passed, while both burst profiles failed. These results do not establish 20,000 simultaneous production games.

## Active releases

| Component | Version / source | Deployment |
| --- | --- | --- |
| Player510 | `321de30c-580d-4ffa-8314-ff84df9c406b`; source `87aec02eeab8ce821d6bfecddfc09041f8a535a9` | `4890c07d-7088-4fb6-afb4-21ce0af41c06`, 100% |
| Canonical3 | `2c6919db-1c34-4bcd-8e18-8ad04a1c69f6`; same source | `25245795-6b61-4576-9cc3-817005f68eb4`, 100% |
| Provider130 | `75c46657-8a1a-426b-979b-6ab147793500`; source `e1527e7596f391afd253e4516de91c854cd959ad` | `1a14e955-63a9-4475-b290-95f8b63c8d84`, 100% |
| Railway wallet | pinned source `fae920e72f97f6aaae8cc0648b3b38739a31ab86` | `926248ef-c678-4d39-93f9-34fc9e6f6c5f`, SUCCESS |

The Railway environment is named staging but serves the live wallet. No separate public dashboard was created. The unchanged native backend remains the source of native identity and account state.

## Session and identity

The old five-minute signed presence lease and companion cookie now last sixty minutes, retaining the same signer, token, wire format and host-only cookie. Still-valid old leases renew on the same session. Separate game/wallet 401 responses no longer delete native login cookies; canonical identity rejection and explicit logout remain authoritative.

A compatible PostgreSQL trigger extends only still-valid active ETB Play records to sixty minutes, bounded by the same active canonical login. Pending, ended, expired, foreign and revoked grants are not extended or revived. Startup verified `leaseMs=3600000`; the latest active expiry sample was `3599952` ms. The original private runtime's one-use grant, explicit exit, late payout and replay rules remain in place.

## One public Player dashboard

Five existing alias routes use the existing encrypted, browser-bound, one-use transfer router. Twenty-two other original routes remain exact, including `superwinn.net/*` and `superwinn.net/api/*`. One transfer-prefix route was added: 28 routes total. Existing staff portals and financial callback routes retain their assignments.

The old public Worker redirects browser navigation through one added service binding. Its APIs, callbacks, static requests and heartbeat remain available for in-flight games and internal provider identity checks. **Never classify an API as navigation because its Accept or Fetch Metadata header looks like HTML.** The source explicitly excludes `/api/*` and `/_player/presence`.

Player509 caused an observed live Play503 regression between activation at 04:12:02 UTC and rollback to Player508 at 04:16:30 UTC: internal identity requests inherited browser HTML headers and were redirected. Player510 fixes that classification. Guest Play then passed on the final releases at 390/1280 pixels. No account, session value, wallet or financial ledger was reset during that correction. The apex game POST retains its direct original Player route. Zero interruption for Play was therefore not demonstrated during the candidate rollout.

Player510 preserves the 438 other Player508 modules and all original assets, nineteen original bindings, namespaces and runtime; only the entry changes and one navigation module/binding are added. Canonical3 preserves its original three bindings and two unrelated modules. The deployed entry mapping is `integrations/canonical-player/player-entry.mjs` → `csar1/entry.mjs`, and `player-navigation.mjs` → `canonical-navigation.mjs`.

## Provider and shared-network controls

Provider130 changes four modules relative to the exact Provider128 baseline; the other 27 modules, assets, sixteen bindings, namespaces and runtime were read back exact. The current dashboard, original provider payload, ETB/player checks, one-use Play flow, heartbeat and approved URL contract retain their behavior.

Responses have a 1 MiB read bound and JSON-object validation. Each session POST makes one attempt. Fixed diagnostic categories record actual status, MIME class, size and known refusal code without recording raw bodies, contacts, identity, cookies, signatures or launch URLs. Fixed launch phases now distinguish pre-provider exceptions from actual session-service failures. No unverified alternate URL, demo fallback or blind POST retry is used.

Authenticated shared-network fairness requires an original canonical active-Player confirmation. Confirmations coalesce and have bounded caching/probes; per-Player, shared aggregate, credential-login and positive network-block controls remain. This improves isolation but does not certify the requested 20,000-Player capacity.

The live signed API account, game, studio and currency reads returned 200, active account, correct apex wallet URL and ETB configuration. Fresh catalogue read: 8,662 unique IDs, 62 studios, 32 currencies. Every retained 11,913 ID has a correct universal route; 3,251 are not in the account's enabled catalogue. The complete missing-ID list remains in `catalogue-audit.json`. No title was deleted or entitlement invented. Current docs use signed `POST https://api.casinosoftwareaggregator.com/v1/sessions` and integer ETB minor units.

Safe pre-release telemetry observed actual provider502 failures. Four generic pre-provider503 failures were also observed in the 04:21–04:23:30 window, with no corresponding provider-session failure aggregate. The04:25:45–04:28:30 sample after Provider130 contained no sampled launch/stage/session failures. Absence of sampled failures does not prove authenticated recovery or title rendering.

## ETB wallet and ledger

The original private financial loader, compiled baseline, start command, Docker/build/network/overlap/draining configuration and canonical balances remain in use. Private source hash `52d1cf196dd60ce86208738155c153028e60ab81f18c96d91cb24c8688babaed` was confirmed again in live startup. The older compiled baseline is `71c78fcdd26532dc688bd0ee661d20b874e8d3f842d2bcce09491ad10e512db7`; it must not replace the private runtime.

A verified signed balance-only adapter delegates to the original handler through a bounded eight-connection read pool. Its exact balance SQL can read one committed snapshot without an exclusive house lock. Original authorization and every debit/credit/rollback lock, journal, transaction receipt and double-entry write remain authoritative. Actual PostgreSQL/HTTP checks prove duplicate settlement occurs once, changed transaction payloads are refused, distinct debits cannot overspend, rollback targets are verified, failure rolls back all legs, account scopes remain separate and ledger deltas reconcile.

Read-only diagnostics are bounded to one inspection per minute and never export player IDs, tokens, cookies, balances or SQL errors. Two observed rejected signed balances, at 04:21:34 and04:25:34, mapped to **ended, expired games while their native login was still active**. Retaining that refusal protects explicit exit; the existing late payout/replay logic remains unchanged. This sample does not classify every rejection.

The first backend candidate failed before activation because root `railway.json` overrode the wallet Dockerfile with the diagnostic transport build. That config is now scoped under `provider-csa/railway-session-transport/`. The original healthy wallet kept serving during the failed build. The unrelated staged Railway delete patch `c6a932e7-c076-43ca-9ebe-8b01d0d14f11` was never accepted.

## Verification and capacity limits

The [latest GitHub CI run](https://github.com/lacasoadmine-star/https-github.com-new/actions/runs/48228344022) passed at source `e1527e7596f391afd253e4516de91c854cd959ad`. It runs presence and original Login/Register regressions, canonical transfer and navigation tests, actual Workers/SQLite/RPC launch and fairness checks, 53 PostgreSQL/HTTP/session/ledger checks, nine isolated backend checks and all three frontend builds. These fixtures do not perform production financial actions or prove 50 minutes of production gameplay.

Final guest browsers at 390 and 1280 pixels each made one JetX Play POST and reached original same-origin phone/password login with the selected game retained, one password input, no email gate, no game iframe and no JavaScript errors. Four old public entries landed on one visible Player root, no visible dialog/duplicate root, and no horizontal overflow. Authenticated production session transfer and paid gameplay were not exercised.

The isolated paced profile sent 20,000 signed balance reads at 500/s, at most 1,000 HTTP connections: 20,000 OK, no errors, transport failures or balance mismatches; p50=35ms, p95=127ms, p99=860ms; wallets unchanged, ledger writes 0. This models one read/player/40 seconds. It does not represent 20,000 simultaneous paid games. Both 4,000-connection burst results are retained and failed. One burst overlapped other local tests, so it is not a clean comparative throughput benchmark. See `wallet-load-results.json`, `wallet-load-snapshot-results.json` and `wallet-load-paced-results.json`.

Remaining acceptance requires actual provider entitlement resolution for the 3,251 missing IDs, authorized existing-Player rendering of each game, diagnosis of any new phase-classified failures, and a realistic mixed launch/round/callback load qualification with sufficient infrastructure. No production test account, extra wallet, synthetic production credit, paid wager, rate-counter reset or external support message was created or sent.

Rollback should use immutable known-good versions, retain the same secrets/namespaces and preserve financial data. Player508 and Provider129 are available; alias assignments can revert using `canonical-route-plan.json` without touching native API routes. Keep the transfer prefix until in-flight transfers expire. A wallet rollback must retain the original private start command and avoid accepting unrelated staged environment changes.
