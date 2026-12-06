# SUPERWIN Agent — isolated static asset cache

Deployed 2026-12-07 (Africa/Addis_Ababa), with strict preservation of Player, Agent and provider Workers.

## Problem reproduced

`GET https://agentsystem.superwinn.net/assets/agent-reference-v2134.js?staff-agent=superwin-staff-agent-20261206-r6` returned a public, identical JavaScript asset with `Cache-Control: private, no-store`. The original JS file contained 454,849 UTF-8 bytes (454,444 JS characters), transferred about 131 KB compressed. Repeated anonymous requests returned identical SHA-256:

`5771cd5ca0e55d90ad75007c9c9eef6c4a89f118e2017e8d82dbfc81308c2a93`

No Set-Cookie header or response personalization was observed; the Agent Worker serves this JS from a static asset map.

## Live implementation

A separate Cloudflare Worker `superwin-agent-static-cache` routes **only** this public JS file through a service binding to the existing `superwin-agent`, without changing its modules or authentication. Service binding: `AGENT` → `superwin-agent`.

- Exact route: `agentsystem.superwinn.net/assets/agent-reference-v2134.js`
- One-file wildcard route: `agentsystem.superwinn.net/assets/agent-reference-v2134.js*` (required because Cloudflare route matching did not capture the live `?staff-agent=...` request with the exact route)
- Only the currently approved query string `?staff-agent=superwin-staff-agent-20261206-r6` is eligible for caching. Unknown queries pass through the original Worker.
- Cloudflare Cache API, short TTL of 60 seconds. A stored absolute expiry timestamp is independently checked, so Cloudflare returning a longer raw cache TTL cannot cause stale content to be served.
- Source integrity check against the known SHA-256 before caching. A changed asset is returned unmodified from the original Worker and **not cached** until the code is reviewed and hash updated.
- All unmatched suffix paths are passed directly to the Agent Worker.
- All original login/API/permissions/payments/withdrawals/wallet URLs remain on `superwin-agent`; no public financial response is cached.
- Temporary QA routes `/_qa/agent-static-cache-v1` and `/_qa/agent-static-cache-v1*` were removed after successful testing.

### Cloudflare rollback

Remove only these two new production routes to revert immediately to the pre-existing `agentsystem.superwinn.net/*` → `superwin-agent` route:

- Exact route ID: `1779987627a148d4ab17cac2fdcd37fc`
- Wildcard route ID: `4cf4b25eecf84cf7ac23dccee5d87411`

No database or Cloudflare Worker redeployment is needed for rollback.

## Live verification

- Mobile viewport 390×850: Agent Login HTTP 200, password control present, no JavaScript exceptions or horizontal overflow.
- Desktop 1440×850: Agent Login HTTP 200, no JavaScript exceptions or horizontal overflow.
- The **actual** `?staff-agent=superwin-staff-agent-20261206-r6` script is fetched with `HIT` and `Cache-Control: public, max-age=60`.
- QA fetches had identical SHA-256. Observed illustrative timings: ~105–148 ms on cache MISS and ~29–47 ms on HIT, not a universal latency guarantee.
- Password Show/Hide works: `password → text → password`. Empty username/password inputs fail required form validation without submitting.
- Anonymous requests to `/api/me`, `/api/agent-operations`, `/api/withdrawals`, `/api/profile`, `/api/permissions`, `/api/payment-settings`, `/api/account-limits` return HTTP 401 and no-store.
- Player `https://superwinn.net/?view=games`: HTTP 200, 48 catalog cards visible on first page, zero JS exceptions. The 11,913-game catalog and provider were not modified by this change.

### Core Worker versions preserved

- `superwin-player`: `47492ca9-9cd4-4926-b597-5f0e2e2100b0` (100%)
- `superwin-agent`: `6957086a-127e-45ad-a786-b3c3cb054820` (100%)
- `superwin-studio-provider`: `ca541c87-8ed4-4244-bc8b-6bb4d76ab7e1` (100%)
- Only new `superwin-agent-static-cache` version `3b659897-071a-4fac-a889-0b63addf238f` was deployed.

## Unverified and excluded

The Agent Dashboard behind an authenticated session, finance workflows (deposit, withdrawal, commissions, player-role permissions), logged-in cross-device sessions and end-to-end real-money game spins could not be tested without an approved QA account. No login, real-player balance or financial transaction was modified or simulated.

The alias `agent.superwinn.net` currently shows an existing Cloudflare Access challenge, whereas `agentsystem.superwinn.net` shows the intended Agent Login. Cloudflare Access settings and the alias route were intentionally not changed.
