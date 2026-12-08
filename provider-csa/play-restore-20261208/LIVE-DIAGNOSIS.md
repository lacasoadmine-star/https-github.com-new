# Live Player launch diagnosis — 8 December 2026

Signed-in Player Play was tested in the live browser for JetX (58059) and 888 Dragons (47584). Both returned **Game unavailable**. The observed JetX document status was HTTP 502; the 888 Dragons document status was not separately captured. The same Player's read-only JetX context returned authenticated=true, ETB, launch_mode=real, reason=null. No wager, balance action or production test account was used.

The operator authenticated into the CSA portal through secure credential collection. The portal confirms positive credit, the correct https://superwinn.net/api/csa/wallet URL, ETB enabled/default, and both tested game IDs in its current catalogue. Recent displayed wallet movements have status ok; this historical observation does not prove current callbacks or every game healthy. No provider setting or financial record was changed.

Provider session telemetry for 7 December 11:30–12:30 EAT (08:30–09:30 UTC) contains 22 HTTP 200 spans. The 8 December 19:54:00–20:05:57 UTC sample contains 235 HTTP 502 and 6 HTTP 404 spans. Counts are observed requests, not unique players/titles or accepted rounds. The failed upstream is POST https://api.casinosoftwareaggregator.com/v1/sessions.

Provider115 already uses the historical Provider97 signed transport, identity entry, play context, catalogue, mailbox provider and security gate byte-for-byte. Runtime date/flags and original origins match. The wallet deployment remains the successful 6 December deployment. Restoring the same request code again has no demonstrated remedy for the observed upstream 502.

The portal currently lists 8,662 games, while the retained frontend cache lists 11,913. Both tested game IDs remain present. No games were removed and the cache was not replaced. This discrepancy is included in the provider support draft for confirmation.

**Status: unresolved.** No session-service restart/recovery control is exposed in the authenticated provider portal. Provider intervention is required. The reviewed support report is in provider-support-draft.txt; it has not been sent. The user directed continued diagnosis on our backend instead of approving an external send; the report remains unsent. Do not claim all games work, retry uncertain session POSTs automatically, substitute demo play, change balances or weaken authentication.

No production code/configuration/deployment changed in this investigation. Existing test/build results remain scoped to Provider115; documentation-only evidence does not require a new deployment. No raw response payloads, private customer identifiers or credentials are saved. A full-response telemetry query was rejected by automatic review; subsequent queries were limited to status/timing fields.

A final one-click live Multihot5 (58069) trace proves Player authentication200, provider account200, wallet health200, Play grant create200, Play grant open200, then provider POST/v1/sessions502 in284ms. The document returns502 after1950ms. No wallet callback or wallet runtime error was observed in the bounded20:38:16–20:38:21UTC window. See backend-path-verification.json. The local gates did not reject this launch; no code change is justified by disabling them.
