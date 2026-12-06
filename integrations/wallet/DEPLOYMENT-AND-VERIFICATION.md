# SUPERWIN — CSA Wallet URL compatibility (2026-12-07)

Purpose: keep the original production wallet active while allowing the official HTTPS domain as a second valid callback URL. **No change to wallet arithmetic, security signatures, account balances, database data, agent permissions, or game results.**

## Live endpoints

- Official callback: `https://superwinn.net/api/csa/wallet`
- Legacy callback: `https://superwin-player.apdiy61.workers.dev/api/csa/wallet`
- Status: `https://superwinn.net/api/csa/wallet-status`

The game provider expects the **exact** `wallet_url` registered in its operator portal. Originally, `play-context.mjs` only accepted the legacy Worker origin. The updated whitelist accepts either of the above **two explicitly verified URLs**. No third-party URL or suffix is accepted, and the account-active and positive-provider-credit gates are unchanged.

## Deployment

- Cloudflare Worker: `superwin-studio-provider`
- Module changed: `play-context.mjs` (one changed module out of 26)
- Previous version (rollback): `cbcf4a98-8879-4062-bd15-f624513d5ae9`
- New version: `5e621d52-e0f7-46b1-8dcc-5fd8e9ce1aa6` (100% live)
- All 16 original Cloudflare bindings were preserved
- Player and Agent Workers themselves were not modified

Rollback must restore the previous Worker version at 100% using Cloudflare Deployments; do not reset or modify the database.

## Read-only and invalid-signature verification

- `https://superwinn.net/?view=games` returned HTTP 200 with 48 cards and no JavaScript exception
- Player Home returned HTTP 200 and displayed 48 cards
- Agent Login returned HTTP 200 with password field
- Catalog `/api/csa/lobby?offset=0&filter=all` returned total 11913, 48 games
- Catalog `offset=11904` returned total 11913, 9 games
- `GET /api/csa/wallet-status` returned `{"currency":"ETB","walletReady":true}`
- Browser-origin unsigned `POST /api/csa/wallet` returned HTTP 200 `{"status":"ERROR"}`, as expected without a valid HMAC signature. An unsigned request is not a valid provider callback and cannot prove signed debit/credit correctness.
- Anonymous `GET /api/csa/play-context?game_id=58059` returned `PLAYER_LOGIN_REQUIRED`
- No production spins, login, real-user debits, credits, deposit approvals or database writes were performed.

An alternate raw HTTP client in the browser testing environment returned 404 on a request that the actual browser-origin fetch handled correctly. Browser-origin fetch was used for the final wallet endpoint verification.

## Provider portal: still to verify

The developer integration can accept both wallet URLs, but reading/changing `GET /v1/account.wallet_url` in the provider account was **not completed**. The provider account might still have a different URL or insufficient credit. Do not claim all 11,913 games can launch real-money sessions until the operator account is verified.

Operator action required if `wallet_url` is not already one of the approved URLs:

1. Open `https://casinosoftwareaggregator.com/portal/` through the authorized operator login.
2. Set `wallet_url` to `https://superwinn.net/api/csa/wallet`.
3. Use the provider's **Send test webhook** function for signed balance/readiness verification in a safe test account, and confirm idempotency/round handling with non-production funds.
4. Confirm provider status is `active`, prepaid credit is positive, ETB is enabled, and player contact requirements are satisfied.

Never bypass signature checks, create fictitious credit, or run transactions against real players for QA. Secrets must be kept in Cloudflare/Railway secret stores and rotated in a coordinated release if exposed.
