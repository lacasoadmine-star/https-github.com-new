# SUPERWIN Player + Agent + Studio Provider: public QA status

Date: 2026-12-07. This is a **read-only health and safety check**, not a new game engine or website. Live URLs checked:

- Canonical Player and Games: `https://superwinn.net/`
- Player alias: `https://play.superwinn.net/`
- Agent Login: `https://agentsystem.superwinn.net/`
- Public catalog: `https://superwinn.net/api/csa/lobby?offset=0&filter=all`
- ETB wallet status: `https://superwinn.net/api/csa/wallet-status`

Run the check with `node integrations/qa/superwin-public-check.mjs` (Node 20+). It uses **GET only**, with no secrets or cookies. Do not run real-money spins, alter ledgers, reset accounts, or merge the Agent authentication model into the Player.

## Live validation

Cloudflare Browser Rendering, mobile 390 × 844:

- Player home HTTP 200, title **Superwin | Player Games**, 48 visible cards in first page, no visible DEMO labels, zero JS errors.
- Public catalog: **11,913** total entries, first page 48, second page 48, no missing IDs in sampled pages.
- Agent Login HTTP 200 and password input present.
- Wallet status HTTP 200, currency `ETB`, `walletReady: true`.
- JetX `csa_58059`: official old Game Details → **Play Now**, one POST to its matching `/games/csa_58059` route, then guest login gate. The unauthenticated `play-context` response has `launch_mode:blocked` and `reason:PLAYER_LOGIN_REQUIRED`, as expected.
- Both Player and Agent domain tracking-only links are normalized to clean domain URLs using the existing Cloudflare 302 rules. Other query parameters (notably `return_to`) and POST gameplay routes are not redirected.

## DEMO field: do not hide the game catalog

The live official catalog's KV snapshot contains 11,913 unique games from 62 studios. **All 11,913 rows currently have `demo: true`**, and all 11,913 advertise mobile support. This is catalog metadata supplied by the provider; it is not a public demo label or proof of how an authenticated session launches.

The live Studio Provider `POST /games/csa_*` path requires `mode=real`, and its signed provider integration **rejects a provider launch response with `demo===true`**. The successful real-money path additionally checks Player authentication, provider account status, approved wallet URL, prepaid credit and ETB wallet readiness.

**Do not implement `filter(game=>!game.demo)`** or clear the KV catalog: either would remove the entire public games catalog and repeat the reported outage. Only an authorized provider account/session test can establish which individual games are permitted for real-money launch. The read-only checks above cannot prove that all 11,913 games are funded and spinning.

## Worker boundaries (preserved)

- `superwin-player`: Player dashboard, authentication, game entries.
- `superwin-studio-provider`: Studio catalog, authenticated real-money provider session and ETB checks. This Worker is currently rolled back to version `5e621d52-e0f7-46b1-8dcc-5fd8e9ce1aa6`.
- `superwin-agent`: Separate Agent Login, deposits/withdrawals and permissions.

These Workers share the SUPERWIN product and can be monitored together, but **they should not share Agent and Player sessions or be merged into one executable**. Do not modify the existing live deployments solely to change branding or remove the `demo` metadata.

## Safety / rollback

Cloudflare redirect rule IDs are preserved in `integrations/seo/superwin-public-url-redirect-20261207.json`. Each can be disabled independently without resetting the database or touching the three core Workers. The test script creates no production record and only reads public interfaces.
