# Stable Player identity and independent game continuity

Continue the current Wallet8e0ff and Provider162/583352 sources without rewinding Owner/Agent management or the original ETB wallet. The provider already receives one validated account-scoped `zplay_…` Player ID; per-play `nw_s_…` aliases remain internal and historical settlements remain valid.

The defects were independent: original create/open transitions invalidated other games, an account-wide active-grant index enforced one game, a shared browser selector replaced earlier receipts, and heartbeat returned its one-minute proposal instead of the existing trigger's actual60-minute expiry. Back also ended the grant. This release scopes transitions/indexes/receipts per game, returns the actual authenticated expiry from the existing UPDATE, and keeps Back distinct from explicit Exit. It preserves native login, revocation, blocked/expired refusals, single-attempt provider POSTs, monetary locks and idempotency. No provider outcome, wallet identity, risk rule or withdrawal gate is changed.

`build.mjs <empty-directory>` reconstructs and verifies all45 actual Provider162 modules from the immutable compressed public-source snapshot. Exactly four module files change;41 remain byte-identical. The asset transformer changes only the navigation and session entries. Versioned imports bypass prior immutable cached handlers on a new document without forcibly refreshing active games.

See `online-migration.md` for prepare/deploy/drain/activate ordering and compatible rollback. New-index preparation runs in the background after listen and never activates itself. Never restore an older single-game bootstrap after activation or end active games to force a rollback.

Validation:18 PostgreSQL/wallet checks,14 actual Worker/client checks, three Chromium viewport flows with warmed old assets, and the full recovered private native/wallet startup twice. The private-runtime evidence checks canonical ETB balances, duplicate bet/win/refund settlement, late credits,60-minute actual response expiry and independent game heartbeats. All financial fixtures are disposable and external-network denied; production paid games and20,000 simultaneous paid players are outside these proofs.

Catalogue evidence records the current8670 enabled IDs/62 studios,8662 shared with the historical8667 list. Five historical IDs are absent; eight are newly present. Possible matching titles are not verified ID aliases and are not inserted or remapped.
