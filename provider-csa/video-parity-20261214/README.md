# Agent balance and transaction repair

The existing balance popup now uses the three compact fields shown in the supplied Agent recording. Financial account detail and commission pages remain available. Staff transaction reports use the canonical read-only finance gateway, materialize the permitted account chain once, paginate in PostgreSQL, and calculate complete filtered totals without mixing game movements into the default view.

`worker.mjs` changes only the existing public JavaScript asset. Its `AGENT_ORIGIN` service binding points to `superwin-agent-static-cache`, the Worker currently serving that asset. Four exact public source anchors must match before any change is applied. If the asset changes independently, the response passes through intact. Authentication, private APIs, sessions, balances, game callbacks, and the existing Agent Worker's configuration are untouched.

Build from the repository root with `node provider-csa/video-parity-20261214/build.mjs`. Run `worker.test.mjs` with Miniflare installed or `MINIFLARE_MODULE` set. `LIVE_PUBLIC_BUNDLE` optionally verifies syntax against a downloaded public asset.

Deploy the wallet service commit first. Upload `release/worker.mjs` as `superwin-agent-presentation` with the service binding above, then assign only the existing `agentsystem.superwinn.net/assets/agent-reference-v2134.js` and wildcard asset routes and the matching `agent.superwinn.net` asset route. Rollback restores the two original asset routes to `superwin-agent-static-cache` and removes the alias asset override. No database data rollback is required.

The additive live index `sw_rebuild.transfers_financial_history_idx (kind, created_at, id)` was created concurrently to support financial-history reads without blocking writes.
