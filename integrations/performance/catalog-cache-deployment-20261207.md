# SUPERWIN public Player catalog cache — December 7, 2026

## Scope

**Live**, isolated `superwin-public-catalog-cache` Worker with service binding `PLAYER → superwin-player`, routing only requests under:

`https://superwinn.net/api/csa/lobby*`

The Worker uses `caches.default` with a **20-second TTL per Cloudflare edge** and a unique internal cache key namespace. This reduces duplicate backend reads for anonymous visitors browsing the 11,913-game public catalog. The original Player Worker and 26-module Studio Provider remain installed and unchanged.

### Safety boundaries

- **Never cache** requests with cookies or authentication headers; forward them directly to `superwin-player` with Cloudflare network headers preserved.
- **Never cache** POST, HEAD, unsupported filter/query keys, error responses, Set-Cookie responses, malformed JSON or unexpected DTO shapes.
- Cache only validated 200 application/json public lobby pages with `games` (≤48), `studios`, `total`, `overallTotal`, `limit=48`, canonical `/games/csa_*` account paths.
- Return `Cache-Control:no-store` to the browser, so an individual user's browser does not store a potentially outdated catalog.
- Cloudflare's original network reputation, rate-limit and other request guards remain active. Requests are forwarded as original requests, including Cloudflare request metadata. The new Worker does not invent IP headers or bypass restrictions.
- No Player login/session, game launch, authenticated provider session, real-money SPIN, ETB wallet, ledger, deposit/withdrawal, Agent or Admin routes were modified.
- Only the cloud route `/api/csa/lobby*` was added. All other routes still use their previous Worker.

## Deployment and rollback

- Worker: `superwin-public-catalog-cache`
- Cloudflare account: project SUPERWIN's existing account
- Production zone route: `superwinn.net/api/csa/lobby*`
- Route ID: `5a93dc6af17d4fad9495bf6f56dfc4db`
- Production source: `integrations/performance/catalog-cache-worker.mjs`
- Safe QA route remains `superwinn.net/_qa/catalog-lobby-20261207*`

**Rollback:** Delete the **single new** Cloudflare route ID `5a93dc6af17d4fad9495bf6f56dfc4db` (not the Player or Provider Worker). The existing `superwinn.net/api/*` route to `superwin-player` then takes over again. Never reset the database or delete user data as part of rollback.

## What was verified

Read-only mobile browser testing on `https://superwinn.net/?view=games`:

- The catalog still reports **11,913 games** and renders **48 initial game cards**.
- API first page: 48 games, HTTP 200; page at offset 48: 48 games; final page at offset 11904: 9 games.
- The cache first replied MISS (511 ms on initial isolated test); subsequent HIT was 55 ms. After activation, cached requests measured 19–29 ms. These are individual observations, **not a population-wide latency guarantee**.
- Anonymous catalog request: cache HIT, 11,913 total.
- An otherwise equivalent request with a cookie: forwarded to the original Player, did **not** use cache, returned HTTP 200.
- Unsupported query parameter: bypassed caching, still returned HTTP 200.
- Nine concurrent anonymous QA requests and ten concurrent production requests all returned valid HTTP 200 with the expected catalog count.
- The current `play-direct-20261207-r3` game UI is intact. Guest click on JetX sends exactly one POST `/games/csa_58059`, then follows the existing Player Login gate (zero modal and zero JS exceptions).
- Agent Login still displays HTTP 200 and a password input, with no JS exceptions.
- `/api/csa/wallet-status` still returns HTTP 200 `currency=ETB`, `walletReady=true`.

**Not claimed:** a large load-test across thousands of logged-in users or successful funded SPIN sessions in all 11,913 games. Performance numbers are single-region browser probes. Do not run production account/financial mutations for QA.

## Next safe performance candidates (not applied here)

The versioned `/player-portal-20261106-r9/cover-art.mjs` (about 718 KB decoded) is already marked immutable and does not require another wrapper. The `player-app.mjs` JavaScript module (about 442 KB decoded) currently returns `no-store`, but caching this session-sensitive code requires its own content stability and compatibility checks. Preserve real-player game sessions rather than making speculative changes.

## Mixed studio presentation — live after QA

- Production source: `integrations/performance/catalog-cache-worker.mjs`, feature `MIX_LIVE = true`, revision `mixed-studios-20261207-r2`.
- A **presentation-only permutation** of the first two public catalog pages (offsets 0 and 48, exactly 96 titles); all remaining 11,817 games and every filtered query retain their original server order.
- The first two familiar cards (JetX and Multihot5) remain at the front; the remainder is distributed to spread studios throughout both pages.
- Original first page: one studio. Live first page: **9 studios**. Live second page: **5 studios**.
- QA compared all 96 original IDs with the new order: **96 unique, 0 missing, 0 changed accountPath, 0 changed providerGameId**. Global total remained **11,913**.
- Filtered studio pages, unknown query keys, authenticated/cookie-bearing requests, wallet and session endpoints bypass the mixing code. `Load more games` still returns 48 then 96 cards, no duplicate UI cards or JavaScript errors.
- After the live change, Play taps on first-page JetX (`csa_58059`), `csa_69184`, and the second-page `csa_64946` each sent **one** matching `POST /games/csa_ID`; guest Player Login still applies, with zero dialogs or JavaScript exceptions.
- Cache Worker previous version for the mixing release: `ca0a471e-50c4-449c-a20c-e02f13a6b3c4`. Current mixed-live Worker version: `08c64405-6fbd-4385-96bc-77088d512ee4`. For emergency rollback, either redeploy the previous version at 100% or remove only the catalog Worker route specified above; never delete the existing Player/Agent Workers.
- Cloudflare original `superwin-player`, `superwin-agent`, and the production game provider code were untouched **by this catalog-cache change**.
