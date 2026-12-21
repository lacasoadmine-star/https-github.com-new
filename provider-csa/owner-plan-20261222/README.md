# Owner finance plan

This patch targets the private Payouts & profit module of superwin-agent-presentation. The reviewed original is version 270a7655-8c0b-4575-9c62-f3664ac14975. It is not a replacement for the full Worker. Keep the original round-control/entry.mjs entry point, bindings and runtime. No Railway restart, wallet mutation or route change is required.

## Isolated checks

Use the unmodified Worker module tree for the base directory. Check its hashes against the manifest before building. Use an empty output directory. Run on Node 24.

    node build.mjs base out
    node test.mjs "$PWD/out"
    node panel.test.mjs "$PWD/out"

Both tests use synthetic identities and amounts. No production Owner login, payment, spin or save is performed. Deployment requires separate authorization. Verify the private module for an active Owner, denial for other roles, unchanged public bundle and both agent domains before relying on live totals. Restore the previously active version if any check fails.

## Accounting

All money calculations use integer minor units. The Ethiopia calendar starts weeks on Monday. Daily, week-to-date and month-to-date end on the chosen date. The payment table uses owner/performance and shows cash flows per agent or player. The aggregate ledger uses management-finance and control-center. Conflicting snapshots are not combined. Posted RTP divides posted game wins by stakes, with refunds and reversals listed separately. Player net is aggregate negative GGR. Current wallet balances remain liabilities. Net after recorded costs excludes unrecorded fees.

Example planning rates are editable previews, not evidence of contracted rates. The positive GGR estimate uses progressive tiers over the selected period. It is displayed separately from payment commission estimates. No scenario changes gambling results, posted commissions or payable credit. The first explicit Owner save creates only the append-only owner_finance_scenarios_v1 table in ROUND_DB. Each verified owner has an independent revision sequence. Unsaved examples are not persisted. A stale save is rejected.
