# Owner payment reports

Owner reports now calculate transaction totals before pagination, display registered account counts, and show completed deposits and withdrawals. History retains native payment identifiers and provides Full View and EPOS information. Date filters, Agent/Player Performance and all-time overview are available.

Validation passed: 40 isolated PostgreSQL/UI checks, 80 responsive browser views and the Worker transport regression. Authenticated live checks covered report pagination, totals, date selection and detail views. No production financial transaction or account change was used for verification. Sampled historic transaction details provide recorded balance changes; absent before/after balances are not fabricated.

A separate provider Player identity issue is being investigated and is not claimed fixed by this reporting release.
