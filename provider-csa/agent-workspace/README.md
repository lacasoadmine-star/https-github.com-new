# Superwin Agent System workspace

This extends the existing Superwin Agent portal using the owner's signed-in reference at `agentsystem.admindigi.com`. It adds the working table and account navigation seen there to Superwin's own authenticated records. It does not copy reference customers, balances, private assets or credentials.

`entry.mjs` wraps the existing `staff-agent-entry.mjs`. Only successful GET responses for `/` and `/assets/agent-reference-v2134.js` are transformed. Every other request and response passes through unchanged, including authentication, transfers, withdrawals, limits, permissions, games and wallet callbacks. All 22 original deployed modules, bindings and runtime settings must remain byte-identical during publication; add the four `agent-workspace/*.mjs` runtime modules and select `agent-workspace/entry.mjs` as the main module.

The imported `staff-agent-*.mjs` files are the exact already-deployed baseline. Export the active Worker to recover them; the retained module manifest verifies their identity. Their existing financial forms are reused without editing their payloads, idempotency keys or cash confirmation checks.

| Section | Implemented behavior | Existing source |
| --- | --- | --- |
| Agents / Players | Search, scoped filters, sort, Columns, copy, CSV export, pagination, wallet row expansion, account details; Players Find/Enter also queries the normal authorized lookup | `/api/users`, `/api/lookup?q=…`, `/api/account-detail` |
| Account | General, Wallets, Commission Plans, Limits, Permissions And Groups, Additional Accesses, Sessions, Payments | Existing account detail and configuration APIs |
| Payments | Deposit/withdrawal history, requests, filters, details, EPOS info, existing withdrawal lookup | `/api/operations`, `/api/agent-payment-history` and retained forms |
| Reports | User Transactions, Commission Calculations, Performance Report, Product Report, exact minor-unit totals | Existing transactions, Agent operations, users, payment history and operation rounds |
| Bets | Casino/Sport tabs, history and current query, filters, detail and totals | Existing operations rounds |
| Network / Permissions | Navigate the authorized hierarchy; inspect actual permissions | Existing scoped users and permissions |
| Header / Profile | ETB wallet, transaction forms, notifications, profile, local display formats, explicit logout | Retained account services |
| Owner tools | Existing commission and credit interfaces; original management UI remains reachable for the owner | Original owner components and `?owner-tools=1` |

Only authorized records returned by the existing API are used. Table totals and CSV cover the loaded, filtered record set. Performance and Product reports aggregate these authenticated records; the live legacy `/api/reports` endpoint returns 404 and is not called. Duplicate payment/round records are counted once, pending/reversed records are excluded, and the date window uses Addis Ababa time. Lifetime FTD cannot be established from bounded payment history and remains `—`; a visible record-scope note prevents confusing these totals with lifetime aggregates. Unknown provider-specific fields show `—`; reference balances, permission groups and settings are never fabricated. The API's existing account hierarchy and write permissions remain authoritative. Display format settings are local preferences, and account records are not persisted in browser storage.

Current direct observations came from the signed-in reference site and four supplied Agent screenshots. The three earlier MP4 attachments in this thread show Player pages; they do not establish Agent video parity. Reference navigation, the eight account tabs, reports, payment lookup forms, table options, filters and format settings were inspected. Real deposit/withdrawal/credit/password submissions were not performed during inspection.

Validation:

- Seven focused source/data/passthrough tests. Run `AGENT_BASELINE_JS=/path/to/current-patched-agent.js node --test provider-csa/agent-workspace/workspace.test.mjs`.
- 86 isolated DOM interactions on the real compiled React frontend for Agent and Owner, using explicitly isolated fixture APIs. These include unavailable-report-endpoint regression checks, real record aggregation, remote Player lookup, account opening, and preserved server denials. They are component/interaction checks, not production ledger or physical-device performance acceptance.
- All three repository frontend builds and nine legacy backend tests using a disposable SQLite database.

For the portable DOM harness, install the pinned dependency in `qa/`, supply `AGENT_BASELINE_JS`, `AGENT_BASELINE_DIR` and `AGENT_STATIC_BASELINE` from the active Worker export, and run `node qa/dom.test.mjs`. The fixture server rejects every write and has no production bindings or credentials. Browser inspection of the real signed-in production Agent remains a separate release check.

Publication must first compare the active Worker version and every retained module to the saved baseline, then perform one content-only upload. Verify the resulting active version and all module hashes. For rollback, restore the previous active version; never reset accounts, replay funding or change wallet data.

The release is live at `https://agentsystem.superwinn.net/`. `release-evidence.json` records the exact active version, module readback and read-only browser checks. The signed-in production Agent opened all main sections and account tabs. Its normal account lookup still returns not found for a player accessible to the separate payment-purpose lookup; the update preserves that distinction and does not widen access. Owner control coverage remains isolated-fixture coverage. No production financial or account mutation was submitted.
