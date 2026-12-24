# Agent dashboard program cache — 25 December 2026

**WITHDRAWN.** The user requested restoring every live code change after
00:26:51 Africa/Addis_Ababa on 25 December 2026. The cache wrapper was removed
and the exact original entry restored at 02:28:32. Active version is
`05eb7adc-b6fe-4574-968f-3ea4e0d080d9`, Ready at 100%. Do not reactivate
the cache release. The adjacent rollback JSON supersedes the publication record.

The following text records the withdrawn release for audit only.

The live Agent page loads `/assets/agent-reference-v2134.js?workspace=superwin-owner-20261218-r1`.
The existing December 7 cache still admits only the December 6 `staff-agent` query
and its old script digest. The current public program is 1,276,221 UTF-8 bytes.
The outer presentation Worker also adds the retained Owner interface, so caching
must verify the final program after this existing transformation.

This change wraps only the active `superwin-agent-presentation` entry. It admits
one exact public script path and workspace query on the two existing Agent hosts.
Only an HTTP 200 JavaScript response with the reviewed byte count and SHA-256,
without cookies or private variation, can enter the 60-second cache. Cache keys
include the digest. Absolute expiry and decreasing browser max-age prevent hits
from extending a stale program's lifetime. Explicit refresh rechecks the origin.
Changed/unverified content and cache failures retain the existing response.

Every other request delegates the original Request, environment and context.
This includes Owner private modules, planning, login, balances, payments, all
writes, Player hosts and games. The public program's bytes and UI remain exact.

## Deployment boundary

- Existing account: `288bc182291438b87a68193627f36ca0`.
- Existing target: `superwin-agent-presentation`, active/latest prefix `635db06f`.
- Entry: `round-control/entry.mjs`.
- Exact entry SHA-256 before the change:
  `2a3daa3dfe231e7215937a26885b7bf92fbaaf7098b961c534673a1bde2481e6`.
- Public program SHA-256:
  `8a18a444c285e2c1c60913b73ec3b3753152995561c642d5773abacdcefc0f92`.
- Keep all imports, re-exports, installed Owner handlers and embedded UI intact;
  bind the original default export locally and wrap that same object.
- Keep all other modules, bindings, routes, settings and Worker versions intact.
- Do not deploy `superwin-agent`'s newer inactive Owner-planning version.
- Do not deploy Railway, change the database, or apply pending environment changes.

The API connector is attached to another Cloudflare account; the correct existing
account is available in its signed-in dashboard. The source helper refuses an
unexpected baseline. Dashboard editing is limited to that verified entry.

## Validation

Run `node --test integrations/performance/agent-dashboard-cache-20261225.test.mjs`.
The focused checks cover exact bytes, reduced origin work, expiry, conditional
requests, cache failure, and opaque passthrough of financial/private requests.
Also run the repository's three frontend builds and legacy backend tests with
their disposable SQLite database.

Production verification must confirm the deployment is active, the entry reads
back exactly, and the signed-in Agent still opens its accounts, Balance, History
and reports. No production financial or account mutation is a verification step.
Check the served public program still has its original digest. Dashboard previews
do not provide a functional Cache API; they cannot establish production HITs.
Terminal urllib requests are refused with Cloudflare 1010 and are not performance
evidence. Do not claim measured production latency or cache-hit rates without
readable production measurements.

Rollback restores the previous `superwin-agent-presentation` version only. It
requires no data, route, financial, original Agent, Player or provider rollback.

## Published result

Version `4715b6e4-8d99-4902-8680-4f3c519cd29d` is Ready at 100%.
The published entry reads back exactly as the reviewed candidate. The served
public program remains byte-identical. The existing signed-in Agent opens its
seven-row Agent list, ETB Balance menu, approved History entries and ten-row
24-hour User Transactions report without an application console error observed.
All 26 focused tests, nine disposable-SQLite checks and three frontend builds
passed. See the adjacent publication JSON for the verification limits.
