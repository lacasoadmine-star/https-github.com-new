# SUPERWIN live one-tap Games fix (2026-12-07)

## Scope and safety

The user requested that clicking the game's picture should immediately begin the official authenticated game-launch flow, without an intermediate details sheet or extra Play Now link. Do not create free/demo balances or bypass any authentication and wallet checks.

This change is in the existing **superwin-studio-provider** Cloudflare Worker, and preserves the existing Player, Agent, Admin and Railway deployments.

- Baseline (rollback) Worker version: `5e621d52-e0f7-46b1-8dcc-5fd8e9ce1aa6`
- New deployed version: `ca541c87-8ed4-4244-bc8b-6bb4d76ab7e1` at 100%
- Asset revision: `play-direct-20261207-r3`
- Modules: all 26 present; 19 static assets preserved.
- Modified **dashboard-r3.mjs** body in `assets.mjs`; updated versioned URL references in four module manifests, to avoid loading cached old code.
- Existing 16 Cloudflare bindings preserved.
- No wallet, provider-account, session, HMAC, ledger, database, authentication or game engine implementation changed.
- No changes to `superwin-player` (439 modules) or `superwin-agent` Workers.

## What the change does

1. The `openDetails` callback, which used to open the details modal, calls the existing `beginPlay(game.accountPath)` function instead.
2. Each dynamically created public card captures the click once, prevents the original details handler from opening a dialog, and navigates via the existing hidden POST form `mode=real`.
3. Existing favorite and like button targets are excluded from click capture, so they continue receiving their own events.
4. The game picture's accessibility label is now `Play <game name>`; its obsolete dialog attributes are removed.
5. The duplicate hero `Play Now` link is removed because clicking the hero artwork now launches the same authorized flow.
6. A rapid second click is still guarded by the pre-existing `beginPlay` in-flight protection.

## Live test evidence

Using a 390x844 mobile Chromium/Playwright session against `https://superwinn.net/?view=games` **after** deployment:

- First 48 cards rendered; dashboard stylesheet appeared once.
- Cover clicks on `csa_58059`, `csa_69184`, and `csa_58872`: each issued exactly one `POST /games/csa_...`, opened 0 dialogs and reported 0 JavaScript exceptions.
- After clicking `Load more games`, count increased from 48 to 96; `csa_63636` on the second page issued one direct POST, 0 dialogs and 0 exceptions.
- Hero artwork sent one `POST /games/csa_58059`, without a dialog.
- Guest Play correctly navigated back to `/?view=games&return_to=...` for Player Login. There was no login bypass.
- Player home: HTTP 200, 48 cards, 1 dashboard stylesheet, 0 JavaScript exceptions.
- Agent Login: HTTP 200, password field present, 0 JavaScript exceptions.
- `/api/csa/wallet-status`: HTTP 200, `walletReady:true`, `currency:ETB`.

## Limits and rollback

These are unauthenticated UI and server-gate checks. **They do not prove that all 11,913 vendor games can open authenticated, funded real-money sessions, produce an animation or successfully complete a spin.** Catalog ID, studio, and provider ID integrity was independently audited earlier. Do not place real bets or create real credit for testing.

To undo only this presentation change, restore Worker `superwin-studio-provider` version `5e621d52-e0f7-46b1-8dcc-5fd8e9ce1aa6` at 100% via Cloudflare Deployments. Do not reset the database.
