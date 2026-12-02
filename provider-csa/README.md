# CasinoSoftwareAggregator on the existing Player dashboard

Live Player: https://superwin-player.apdiy61.workers.dev/?view=games

The final scope follows the user's correction: all provider games belong in the existing All Games grid and its original cover/detail/Play Now flow. The separate Studio games page/banner was retired. `/provider-games/` redirects to the original dashboard. The new service has no public workers.dev route; the existing Player binding serves it.

Authenticated API inspection returned11,913 games across62 studios, including70 SmartSoft titles, with ETB enabled. The catalogue is cached under the new `csa/catalog-v1` KV key. The existing74 entries plus11,913 new provider entries produce11,987 catalogue rows. The existing renderer, detail sheet, favourites and launch links remain in use; bounded96-card rendering and search keep the phone DOM small. Provider IDs use the separate `csa_` prefix.

The existing Player serves `/games/csa_<id>` for each new game. Play Now currently opens the provider's free DEMO, clearly marked DEMO, before the requested prepaid funding and real-wallet activation. The studio's own UI, artwork, sound and gameplay run in its launch frame. Demo balances are never presented as the operator's ETB balance.

## Publication and verification

- Player497: `8e8574db-0a29-43ad-867c-c87fc3b8751c`, deployment `0934c388-79c4-4880-9305-8ced240541a0`,100%.
- All436 pre-existing Player modules and the existing additive entry remain; only this task's small wrapper changed. All19 bindings, original assets and exports were verified unchanged from496.
- Provider service version5: `e87bb845-e343-4ebc-8371-dbfbca979240`. Its credentials are server secrets and absent from source/client responses. Public workers.dev and preview routes are disabled.
-17 source/protocol/router/preservation tests passed. The final existing-dashboard browser fixture passed16 checks at desktop and phone widths. Wallet tests separately passed35 checks, including19 real disposable PostgreSQL cases.
- Fresh live browser verification confirmed the11987 count,96 initial cards, no separate section, the original Multi Hot40 detail link `/games/csa_69562`, the real SmartSoft DEMO frame and zero page errors. This is one actual launch verification, not testing all11913 games. No production wager was made.

## Wallet activation remains pending

The signed seamless-wallet adapter is implemented and tested in `server/` for the existing canonical ETB wallet, transfers and ledger. It de-duplicates account/transaction IDs, supports independent credits, zero amounts and rollback movements, and verifies raw-body HMAC signatures.

The live update of the broad existing Railway Function was rejected by automatic approval review because its full runtime payload included unrelated implementations and had a large potential impact. It was not executed. A safer dedicated CSA-only service using the same database was prepared; Railway refused its creation because the account trial has expired. No new wallet service or production schema migration was deployed. The existing Function remains unchanged. The two new CSA credential variables were stored without a redeploy and are unused by that existing runtime.

The provider account inspection showed active status,2USD credit and no wallet URL. The owner explicitly defers the200USD prepaid payment until catalogue/integration review. No payment was initiated. Provider portal configuration requires its normal authenticated operator session; no password was supplied or bypassed. Planned wallet URL: https://superwin-player.apdiy61.workers.dev/api/csa/wallet . Real-money launch remains guarded while this connection is incomplete.

Earlier standalone-gallery fixtures and source checkpoints remain as history only; they do not describe the final active dashboard. The retained separate-game construction checkpoint stays outside this provider release.
