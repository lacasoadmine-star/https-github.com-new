# Restore Player Games from 15 December 2026

The target was studio release 173 and the Player dashboard in edge release 24, by the Ethiopia deployment timeline. This build preserves current game IDs, signed wallet processing, authentication, rankings, payment screens and the separate Agent service. It does not set a payout percentage, replay historical transactions or change studio results.

Use only exported JavaScript module trees, stripped of binding values. The public rows file uses the eight fields described in verify.mjs. Do not commit any exports. Keep these files outside this repository.

1. Rebuild the first Games release with `restoreGames(studio195, studio173)` from restore.mjs. Its output matches the version 198 deployment.
2. Run `continueGames(studio198)` and `playerDashboard(edge42, edge24)` from continuity.mjs. Inputs and outputs are dictionaries mapping module paths to UTF-8 source. Check all hashes against the inspected, tested builds. Write the latter output to an empty directory for the next step.
3. Run `node verify.mjs studio195 studio173 rebuilt-edge public-rows.json` in this directory. All launches are isolated fixtures. A simulated registration interruption, a ranking scheduling failure and an explicit provider refusal are expected events.
4. Validate that existing bindings, module types and runtime settings are unchanged and the expected active versions still have all traffic before deployment. Preserve the previous release IDs for recovery. Do not deploy a full repository rollback.

The waiting changes cover catalogue reads, winner reads, registration, launch, presence and game heartbeats. Closing a view or selecting another filter can still cancel its read. A negative provider or account decision remains authoritative. No new retry of a session POST, spin, debit or credit is introduced.

## 19 December follow-up

For the touch update, apply `studio199` to the output of `continueGames`. Apply `edge44` to the output of `playerDashboard` and the original edge 24 module dictionary. Both functions are in handoff.mjs. Add `--touch` to the verification command above, using the new edge output. The historical command remains valid for its original inputs.

One browser selection owns navigation. A late result from a dismissed sheet cannot replace a different selection. Public lobby lookups have a bounded recovery path. The isolated coalescing tests exercise over 256 pending logins and keep results scoped to their login, title, device, origin and grant. Existing request guards remain authoritative across workers.

Only an explicit HTTP 502 JSON refusal containing just `LAUNCH_FAILED` can start a single follow-up attempt. This follows [CSA API documentation](https://casinosoftwareaggregator.com/docs/) and requires a fresh positive heartbeat on that same grant. A gateway page, transport error, ambiguous reply, revoked grant or rate limit must never trigger that second POST. A player can explicitly try again from the existing form. The authenticated provider alone determines the outcome of a spin.

The default period is Monthly. Daily and All Time stay selectable. The promotion dated 15 December is labelled with its date. Current eligibility information remains accessible in Promotions. No historical transfer or win is recreated.

## Catalogue title lookup

Use `titles200` from title-search.mjs on the prior studio output, retaining the same edge. Verify with `--titles` in place of `--touch`. This adds exact title comparisons ignoring spaces, underscores and hyphens. Existing partial search, studios, favourites, categories, enabled listings and game IDs remain authoritative.

## Confirmed launch refusals

Use `withRefusalMessage` from launch-refusal.mjs after `titles200` and run the same verification with `--reviewed`. An optional CSA message string is allowed alongside the explicit `LAUNCH_FAILED` code. An uncertain gateway response, an HTTP Retry-After header, any other property or any session data still prevents replay. The text of the provider message is never logged or displayed.

## Live Winners and one-tap navigation

Use `edgeWinners(edge53['worker.mjs'], readFileSync('live-results.mjs', 'utf8'))` from `live-winners.mjs`. Preserve the other four modules. Keep the old feed URL available to open tabs. On Telegram version 32 apply `winnerLinks` from `winner-telegram.mjs` only to `enhancements-20261214/telegram-promotions.mjs`. Verify the resulting worker with `node check-hourly.mjs <assistant> <bot> --live-winners` against local exports, with outbound requests mocked. Do not change schedules or regenerate historical posts.

The shared public feed serves up to ten settled ETB payouts including returned stakes. Monthly, Daily and All time rank rounds by amount. Live requests today's recent payouts every 15 seconds while visible. Repeated masked IDs are possible. The separate native tournament screen keeps its own scoring and sign-in. The daily photo fallback is retired. Promotions links directly to the current Telegram edition.

On Home and Games, test swiping versus tapping, Share, both periods, View all and returning from game details. Open `/?view=winners` and `/?view=promotions`. Verify a cached period switch clears any open row. Confirm a Play Now tap gives one request for the chosen game using an intercepted launch in an isolated browser. The script must never replay a wager.

## Confirmed credits and public lobby recovery

Run `confirmedRounds(modules)` from `confirmed-rounds.mjs` on the provider version 205 export. Only worker.mjs, wallet-delivery.mjs, assets.mjs and dashboard-patch.mjs change. Run `SUPERWIN_PROVIDER_FIXTURE=/path/to/built/modules node --test provider-csa/guest-play-entry-20261212/confirmed-rounds.test.mjs` with the source-only module directory and offline test transport.

A verified positive CSA credit keeps its existing wallet request alive through the Worker's waitUntil mechanism. The two exact credit aliases also keep their original request to the strict server verifier. Lifetime extension is bounded by the platform. Only the real wallet response can acknowledge an award. No credit retries, ledger changes or payout adjustments are added. Keep the provider's original round results, authentication checks and duplicate receipt protections. The separate local model's theoretical return is 96%. This number does not describe the configured math for external games.

Only anonymous dashboard catalogue reads get a 12-second recovery deadline, including body decoding. Check a second mount during the first read, a frozen response, hidden-tab failure and resume, search while the original response is pending, and opening Play from a card. The full catalogue page should require no hidden launch forms.

## Seven-day payouts and the seven games with the most paid rounds

Use the existing Railway wallet source for the read-only reporting change in server/winners.mjs. The verified weekly view covers the current Addis Ababa date and six previous dates. The game report counts distinct account, player, title and round combinations with a positive verified ETB payout, including returned stakes. Counts depend on volume. A game's top payout, its masked recipient and the time of the latest payment are separate values. No changes to game math or settlement.

After verifying sw_week_ready and sw_games_ready, apply weeklyProvider from weekly-winners.mjs to the provider 206 export. Only worker.mjs, report-read.mjs and wallet-backend.mjs change. Preserve all bindings, handlers and both SQLite exports. Verify GET /api/csa/winners with period=week and with order=games for week and all. The signed reader supplies up to ten games and the provider filters to seven currently listed games. Periods and sort modes have separate caches. Never synthesize a missing result.

Use weeklyEdge(worker, feed) from the same module with SEO version 54 worker.mjs and the current live-results.mjs source as feed. Retain the previous feed URLs. Check /?view=winners&period=week and /?view=winners&period=all&order=games on mobile and desktop. Only the selected row can own Play. Test game launches with intercepted network traffic. Use the disposable PostgreSQL instance for winners.test.mjs and callback-admission.test.mjs.
