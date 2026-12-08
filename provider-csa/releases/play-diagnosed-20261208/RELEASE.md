# Bounded provider-session diagnostics — 8 December 2026

Complete33-module package based on active Provider115. Main remains player-services/entry.mjs. Only api.mjs changes; provider-failure.mjs is added. All31 other modules, every served asset, request payload/HMAC, original errors, one-attempt behavior and native wallet/auth logic remain exact115.

For failed POST/v1/sessions only, a bounded classifier logs status and fixed categorical labels. At most8KiB/250ms is inspected. No raw response, URL, request data, headers, contacts, credentials, launch tokens or arbitrary provider message is emitted. Known provider error codes are explicitly allowlisted. Diagnostics cannot throw into Play and successful sessions emit no new log.

This release provides the missing failure detail needed to investigate the observed upstream502. It does not claim to restore a failed upstream or make every title playable. There are no automatic provider-session retries, demo substitutions, public debug endpoints or new permissions.

Validation:7focused transport/privacy checks,4actual Miniflare5/workerd flow checks,9backend tests against disposableSQLite with production networking disabled, and all3frontend builds passed. The unchanged-byte manifest is provider-csa/play-diagnostics-20261208/module-manifest.json.

Activation must inherit all16existingbindings, runtime/date/flags/exports/namespaces and44routes. Verify all33staged modules before switching traffic; preserve original Player/Agent/SEO/canonical/registration/backend deployments. Source must be persisted first. Rollback target is Provider115 ee08d8a3-5408-410d-b59f-c6aeb35490b1. Authenticated native game rendering remains to be checked after activation; no wager or financial test is authorized by this release.
