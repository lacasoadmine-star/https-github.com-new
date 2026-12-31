# Superwinn Daily Race

This is a candidate for the existing Winners panel. The HTML demo uses generated sample players and cannot send money. The server feature is off unless explicitly configured. The speed-only Railway release does not contain this feature.

## Player rules

* The eligible day is [00:00, next 00:00) in Africa/Addis_Ababa, UTC+3. One paid round with a verified return greater than its stake scores one point. Official stake, payout, history and consecutive wins stay intact. The game winnings and the extra tournament award have separate entries.
* The table lists 1,000 award positions, independent of the points leaderboard. The first position opens at midnight and one more opens every 86.4 seconds. Reconciliation runs once a minute. Slots can remain empty. Availability is checked again inside each transaction. Up to 12 payments are processed per pass to catch up after interruptions.
* All deposit amounts are treated equally. Each account receives at most one award per day. The queue prioritizes verified winners who did not receive an award yesterday. Within each group it uses earliest qualifying finish, then stable internal account order. This does not guarantee completely different winners every day. If yesterday's winners are the only candidates waiting, they can receive an award again.
* The largest 25 awards total 105,000 ETB. The remaining 975 positions pay 200 ETB each. Together they total 300,000 ETB. A new day gets its own cap. Unused funds stay in Games Reserve. Official game wins never consume tournament quota.
* The personal summary shows the linked game payout, additional award and gross sum separately. The public rows omit private IDs, amounts won in the underlying game and round identifiers. The tournament records are separate from the signed game journal. Reversals before award are excluded. The scheduler does not automatically claw back a posted tournament award after a later reversal.

## Release and verification

Use the existing wallet source containing the speed change at 84b43dc. The patch is scoped to provider-csa/server and provider-csa/daily-race. No other application is needed. Apply only to a clean checkout with matching source.

1. Verify the existing sw_support.verified_rounds reader has recent, confirmed, non-voided wins for this CSA account and that exact bet and win transfers reconcile. Stale or unavailable verification prevents activation. The scheduler cannot generate confirmations. Review query time on representative data before enabling. The reporting connection has a 4.5-second timeout.
2. Apply reserve-schema.sql to the intended wallet DB before enabling reserve mode. No existing table is replaced. The two new tables hold the policy and receipts. Keep the same production binding, account and session checks. SW_DAILY_RACE unset disables the feature. Setting preview displays estimates without transfers. Setting reserve allows the existing Owner control to start or pause payments.
3. Use patchProvider and patchAgent from build.mjs on freshly exported matching Worker module maps. Keep bindings, routes, exports, security and unrelated modules intact. Verify the public panel and the owner view on a private candidate with mocks. The transformations reject unknown anchors. Do not publish historical full Worker snapshots.
4. Only the authenticated Owner can authorize a policy using the existing control center. The start action requires a positive reserve floor in ETB, a full day's funds above that floor, recent verification and the current revision. The first possible award is next local midnight. No example sets the live floor. The private worker debits only the house wallet, credits the recipient, and writes both ledger legs, proof link, audit and notification atomically. Each payment rechecks the remaining floor and the exact underlying win. A busy wallet defers the attempt.
5. Check feature status and transfer receipts before any retry. Pause in the owner controls to stop payments. Reverting the Worker presentation does not pause a running server policy. Preserve the payment history on rollback.

For local QA use Node 24 and a disposable PostgreSQL test instance listening on 127.0.0.1:55432 with the repository's existing csa_qa fixture. From provider-csa/server run node --test --test-concurrency=1 daily-race.test.mjs ../daily-race/integration.test.mjs. Run node ../daily-race/demo.mjs /tmp/Superwinn-tartan.html to regenerate the offline example.
