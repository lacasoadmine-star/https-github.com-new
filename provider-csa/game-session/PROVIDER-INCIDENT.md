# Provider session incident — 8 December 2026

The Play performance release is active, but real provider launch failures remain. Do not report all games fixed.

Read-only production telemetry for the existing Provider Worker shows POST /v1/sessions returning 787 HTTP 502 responses, 10 HTTP 404 responses and 7 HTTP 200 responses between 19:00 and 19:30 UTC, before this release. The 19:36–19:41:03 UTC sample contains 133 HTTP 502 and one HTTP 404. These counts are observed spans, not distinct players, titles or accepted rounds. No request bodies, cookies, signed headers, contact records or launch tokens were exported.

The new direct-navigation sample at 19:37:36 UTC records status502 / PROVIDER_INVALID_RESPONSE. Public read-only currency status returns 200, ETB ready; wallet status returns 200, walletReady true. New lifecycle asset responses return 200 and match source hashes. Guest Play still opens the original Player login and retains the selected game return path.

Next action: the provider operator must investigate the existing /v1/sessions gateway/upstream responses and confirm its session service and studio availability. No provider administration channel is connected here. No message has been sent to a third party. After the upstream service is restored, verify an authorized real Player's native game rendering; financial wagers require the appropriate user participation. Do not replay uncertain session-creation POSTs automatically, fabricate a launch URL, substitute demo play, weaken account checks or alter wallet settlements.

The performance release does not modify provider payload fields, HMACs, original account records, game identities or ETB wallet callbacks. Keep it active unless a separate regression is demonstrated; the upstream 502 existed on the previous version as well. Full readback, source hashes and test scope are recorded in verification.json and module-manifest.json.
