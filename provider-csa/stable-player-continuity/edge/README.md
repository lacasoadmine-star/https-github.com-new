# Per-game browser receipt cache

This overlay starts from the exact live Provider162 snapshot at
`/workspace/recovery/stable-player-20261212/provider162-current/modules`.
`worker.mjs` has only two substitutions: append every cookie returned by
`renewReceipt`, rather than coercing an array into a single Set-Cookie header.
Its stable `profile.account_player_id` provider payload is unchanged.

`play-shell.mjs` changes only the session-module URL revision. The independent
`back-continuity.mjs` transformer removes Back's end call and revises the session
module's navigation import. Both URLs use `stable-player-continuity-v1` because
the retained asset handler serves immutable year-long cache entries. Every
other asset entry stays exact. Existing executing scripts are not force-loaded;
new documents and reloads receive the new chain. The monitor's explicit Exit
request and all native logout/revocation checks remain unchanged.

`scoped-receipt.mjs` separates each validated game selector from its immutable
UUID receipt name. Only an explicit successful launch changes a selector.
A delayed heartbeat/exit response cannot overwrite or clear a newer game's
selector or another grant's encrypted receipt. Original AEAD origin, login,
game and expiry checks remain in `play-receipt.mjs`; original authenticated
server heartbeat/end checks still decide whether a grant is usable.

The v2/v1 formats remain readable. One bounded migration backup preserves the
pre-v3 active receipt when a new game's compatibility copy replaces the old
shared cookie. Already indexed v3 games do not create this backup. Renewals
never migrate a fixed selector. A bounded fallback reads at most eight owned
UUID receipts for pre-v2 frames whose original compatibility copy expired.
Every candidate still passes the unchanged AEAD checks and server heartbeat.

Explicit launches budget their observed cookie jar to eight game selectors,
eight UUID receipts and 8192 Cookie-header bytes, including unrelated cookies.
The new game has priority, then legacy migration and existing game groups;
old Worker compatibility copies are included where space permits. Evictions
touch only owned receipt-cache names. Original authentication/presence cookies
are neither edited nor cleared. If unrelated cookies leave no room for a new
receipt, the original successful direct game-shell fallback remains available.

Heartbeats budget UUID receipt values only; they do not write or clear fixed
selectors or shared legacy cookies. Delayed HTTP responses can leave an orphan
UUID cache entry until a later trim, but cannot change the selected grant.
These are browser cache bounds, not limits on accounts, game availability,
canonical wallets or active server grants. Eviction never ends a game or
replays a provider POST. Active frames continue using their original grant;
a later cache miss requires the existing explicit Play flow.
