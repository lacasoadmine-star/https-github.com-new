# Superwin Play reliability and load — 8 December 2026

The live release package is `../releases/etb-20261208`; its entry remains `player-services/entry.mjs`. This change targets only the existing Provider Worker, retaining the original Player, Agent, registration, canonical routing, backend, wallets, signed callbacks, game identities and native provider URLs.

Changes:

- Read-only game status checks run every 25–30 seconds with jitter, pause in background tabs, and resume once on focus/visibility/online restoration. Page suspension never ends or recreates a provider session. Server revocation and explicit Exit retain their authority.
- The 11,913-title catalogue is indexed once per cached catalogue object, preserving original game objects. Existing in-flight launch coalescing remains intact.
- Signed identity reads have a six-second deadline. Identity, provider and wallet transports explicitly refuse redirects, retaining the same signed request bodies and credentials on the configured first hop.
- Direct game navigation emits bounded result codes and rate-sampled, one-hour diagnostics with no player IDs, cookies, balances, contacts or launch URLs. Other assets remain byte-identical; the changed game script has a new immutable version URL.

Verification:

- 44 focused Node checks passed, including catalogue indexing, immutable asset preservation, session lifecycle, ETB validation, launch coalescing, role isolation and registration continuation.
- Three actual workerd tests passed with Miniflare 5.20261207.0, production compatibility date `2026-12-01` and the two original flags. A 100-request duplicate-Play burst opened exactly one verified ETB provider session; redirects never leaked credentials; a stalled identity read created no grant/session.
- Nine backend checks ran against disposable SQLite with production network access disabled. All three frontend builds passed.
- A controlled 1,000-client, 60-second scheduler simulation produced 3,000 status checks versus 5,000 previously (40% fewer checks in this component). Hidden pages made zero periodic checks. This is not a production capacity benchmark.

Run `npm install` in this directory, then `npm test`. The runtime fixture intercepts every outbound request and uses synthetic identities and ephemeral KV. It creates no production accounts, balances, wagers or callbacks. `node build-assets.mjs` rebuilds only the two game lifecycle assets and refuses drift in the other eighteen original assets.

Production already enabled `fetch_redirect_error`; an older QA runtime initially lacked that flag. Do not report that QA mismatch as a proven production outage. Explicit redirect refusal is a portable equivalent, not a change to runtime settings. No claim is made that every paid title has been rendered or wagered. Provider credit, currency/country availability and documented launch quotas still apply.

Deployment must inherit all sixteen original bindings, preserve both Durable Object namespace IDs, all 44 routes, runtime settings and all 24 unrelated Provider modules. Stage an immutable version, compare its complete 32-module hash manifest and configuration before activation. Roll back to Provider version `e0025d0c-4f69-46fb-8f94-14410a178d72` if activation checks fail. Activation IDs and checks belong in `verification.json` after readback.
