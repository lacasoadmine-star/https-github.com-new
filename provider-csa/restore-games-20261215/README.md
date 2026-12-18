# Restore Player Games from 15 December 2026

The target was studio release 173 and the Player dashboard in edge release 24, by the Ethiopia deployment timeline. This build preserves current game IDs, signed wallet processing, authentication, rankings, payment screens and the separate Agent service. It does not set a payout percentage, replay historical transactions or change studio results.

Use only exported JavaScript module trees, stripped of binding values. The public rows file uses the eight fields described in verify.mjs. Do not commit any exports. Keep these files outside this repository.

1. Rebuild the first Games release with `restoreGames(studio195, studio173)` from restore.mjs. Its output matches the version 198 deployment.
2. Run `continueGames(studio198)` and `playerDashboard(edge42, edge24)` from continuity.mjs. Inputs and outputs are dictionaries mapping module paths to UTF-8 source. Check all hashes against the inspected, tested builds. Write the latter output to an empty directory for the next step.
3. Run `node verify.mjs studio195 studio173 rebuilt-edge public-rows.json` in this directory. All launches are isolated fixtures. A simulated registration interruption, a ranking scheduling failure and an explicit provider refusal are expected events.
4. Validate that existing bindings, module types and runtime settings are unchanged and the expected active versions still have all traffic before deployment. Preserve the previous release IDs for recovery. Do not deploy a full repository rollback.

The waiting changes cover catalogue reads, winner reads, registration, launch, presence and game heartbeats. Closing a view or selecting another filter can still cancel its read. A negative provider or account decision remains authoritative. No new retry of a session POST, spin, debit or credit is introduced.
