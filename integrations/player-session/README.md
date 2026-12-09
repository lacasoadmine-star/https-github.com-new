# Player session repair — 9 December 2026

The active Player507 `player-session-v236.mjs` signed companion lease and its cookie both expired after five minutes. A hidden game or interrupted presence heartbeat could therefore invalidate the still-existing native login. The replacement retains the same session token, signature key, wire format, host-only cookies, credential login and server authorization. Its lease and cookie now last sixty minutes. Still-valid old leases renew normally during rollout; expired or forged leases remain rejected.

A 401 from a separate game/wallet handler no longer deletes the canonical login cookie. Canonical identity rejection and explicit logout still clear both cookies. This does not grant access to a refused game or wallet request.

`presence.mjs` replaces only `player-session-v236.mjs` in the existing 439-module Player Worker. Retain the other 438 modules, assets, bindings, namespaces, routes and runtime settings. Stage a version, compare source/configuration, then activate. Rollback uses the previous immutable version and does not restore or alter data.

Validation: seven focused tests, an actual Workers runtime recovery test, eighteen original portal/login/registration regressions, nine disposable SQLite backend checks and all three frontend builds. Offline time is advanced in the tests; this is not a production fifty-minute gameplay observation. No production account, wallet or money mutation is part of verification.
