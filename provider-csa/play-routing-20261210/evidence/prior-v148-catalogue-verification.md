# Complete catalogue verification — 10 December 2026

**All 11,913 original game entries were present, with zero missing, extra or duplicate IDs across all 249 lobby pages.** Names, studio identifiers, studio display names, original game routes and current Play-destination metadata matched the original reference and full public catalogue.

This is an exhaustive catalogue and route-metadata audit. It is **not proof that all 11,913 provider frames render, accept a spin or settle a wager**.

## Audit interval and release

The read-only sweep ran from **09:05:10 to 09:09:21 EAT** (06:05:10–06:09:21 UTC), on 10 December 2026.

The activation receipt supplied with the audit identifies Provider **v148**, 100% traffic, deployment `129d9fa8-ec76-4f0d-b4d1-67df77db9235`, activated at `2026-12-10T06:04:51.777Z`. Release source: [`1c66cdbfe5a43418090a1d5c3caf98a61aa95f2c`](https://github.com/lacasoadmine-star/https-github.com-new/commit/1c66cdbfe5a43418090a1d5c3caf98a61aa95f2c). CI run `48484169437` was reported successful. Activation was verified separately from this public-API sweep.

## Exhaustive results

| Check | Result |
|---|---:|
| Original reference entries | 11,913 |
| Full public catalogue entries / unique IDs | 11,913 / 11,913 |
| Lobby pages fetched / HTTP 200 / passed | 249 / 249 / 249 |
| Combined lobby entries / unique IDs | 11,913 / 11,913 |
| Missing original IDs | 0 |
| Unexpected IDs | 0 |
| Duplicate IDs | 0 |
| Original title, studio-code or studio-name mismatches | 0 |
| Original account-path mismatches | 0 |
| Play-destination identity mismatches | 0 |
| Full-catalogue versus page metadata mismatches | 0 |
| Stable lobby ordering mismatches | 0 |
| Other game or page invariant issues | 0 |
| Entries with `demo: false` | 11,913 |

Offsets were `0, 48, …, 11904`. Each complete page contained 48 entries; the final page contained nine. The companion [catalogue-verification.json](catalogue-verification.json) retains every page's offset, HTTP status, row count and response-body SHA256, without duplicating all ID lists.

## Current Play destinations

| Catalogue state | Entries |
|---|---:|
| Play destination using the original provider ID | 8,671 |
| Play destination using a disclosed current replacement ID | 239 |
| Total eligible Play destinations | **8,910** |
| Original entries retained but listed unavailable | **3,003** |
| Total original entries | **11,913** |

Every page reported the same provider-catalogue timestamp: `2026-12-10T05:40:28.052Z`. These availability counts describe that snapshot; they are not hard-coded historical entitlements.

The original dashboard is [Games](https://superwinn.net/?view=games). Original entries retain `/games/csa_{original_id}`. Available entries expose a `playPath` for that original ID or their disclosed `currentGameId`; unavailable entries have no Play destination. The audit checked these route identities for every entry. It did not create or inspect private provider-session launch URLs.

## Method and reference

The audit used the original archived reference key `csa/catalog-before-19273ad-20261209`, updated at `2026-12-02T00:16:42.891Z`, and compared it against `GET /api/csa/dashboard-catalog` plus all 249 `GET /api/csa/lobby?filter=all&category=all&offset=…` pages. Title comparison applies the source runtime's existing whitespace trimming; IDs and studio values retain their exact values. Lobby ordering was checked against the runtime's stable SmartSoft/featured ordering.

Exactly **250 public GET requests** were sent with concurrency four, `User-Agent: Superwin-Restore-Verification/1.0` and `Cache-Control: no-cache`. There were no retries, followed redirects, authentication cookies, Play/session requests or financial calls.

## Checksums

| Evidence | SHA256 |
|---|---|
| Original 11,913-entry reference export | `4afeed0c7743fef7a21682d318dc603bef7337a9f0c88418b9ab90f1a4b8ba2a` |
| Full catalogue HTTP response body | `1c4a694c8f8dd59c126b786774025a70cc46172c3c799addc77bb8d0f1cae127` |
| Published `assets.mjs` module | `ec717a45501b93db52333e76540fb02a8821e87b29b90f1db3579679747d6fac` |
| Published `catalogue.mjs` module | `3752dae4d1b79938e9e7df695d74d7cb5a33194afcfd14dbece1812b7407930d` |
| Published `directory.mjs` module | `d94c44281029aaa27ca13d630aec6c116e956956a55905c7ad7db91a8a73c16c` |
| Original detailed audit report | `850c6814635ceed9d50a8bd3e59287dae0cf77153114c52a9c9628ee9ce8bf73` |

The full HTTP body was 8,095,990 bytes. It is not duplicated in this compact evidence package. The JSON summary also records the formatted snapshot, audit script and build-manifest hashes. The asset checksum is the published module checksum from the release manifest; this sweep did not separately fetch browser assets. Retention of the v143 core is covered by the separate source/runtime audit, not by this catalogue check.
