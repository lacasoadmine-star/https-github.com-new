# Additive Agent creation and supplied video views

The existing Agent workspace gains the reference `+ Create` header action and an Agent form. All original routes, account views, payment actions, reports, notifications, profile settings and Owner tools remain in place. Player and provider Workers are separate release targets and are not modified by this change.

The canonical backend authenticates the original raw/hashed `sw_session`, checks active status and reads the actual persisted Agent tier. Owner can create Master Agent, Super Agent, Agent or Sub-Agent; Master can create Super Agent or lower; Super can create Agent or Sub-Agent; Agent can create Sub-Agent. Sub-Agent and Cashier cannot create higher-level staff. The creator is always the parent; clients cannot select another parent, grant permissions, change existing roles or allocate money.

New accounts use the original users table, public ID allocator, PBKDF2-SHA256 password format and one zero-balance canonical wallet. Creation and its tier/audit receipt commit together. A keyed request fingerprint and transaction lock make repeated or uncertain submissions resolve to the same account. Existing users, sessions, balances, credit facilities, transfers and ledger entries are not updated. No production test account or financial transaction is necessary for verification.

The original Owner tier editor remains authoritative for existing accounts. The new Permissions display reads this operation's server-returned scoped capability while retaining every other original permission. New creation requests pass the existing users-mutation edge preflight and an independent canonical backend hierarchy check. Unknown or unavailable creation data does not enable a button.

Performance Report mobile cards now show Agent/Player ID, username, Player Signups and FTD Count as in `23093.mp4`. Existing Details/Additional and Wallets sheets, History/EPOS Info, User Transactions, Commission Calculations, Payment Requests, filters, totals, account menus and Format Settings remain the original implementations. Missing source data is not replaced by values from the recordings.

All four supplied recordings were inspected. `1000006604.mp4` repeats the Agents/transfer/payment/profile recording in `1000003694.mp4`; the other recordings provide Performance and History/Reports/navigation views. Reference identities, balances and transactions are not imported.

The Agent build starts from verified active Agent109 (`d2318f1b-09f1-4c26-a183-a5575cd16970`). Its 47-module baseline is checked against the existing manifest. Three original presentation modules change, three modules are added, and 44 original module hashes remain exact. Pending uploaded Agent110 is not the live baseline. Bindings, runtime date, domains and routes must remain unchanged.

The backend starts from the current Wallet source `52e30aa51801341ddb7aced70569e603d833f3f6`. The parent branch has no later changes under `provider-csa/server`. The original start command, private wallet source/loader, session continuity, online index guards and financial handlers remain intact; only Docker copying and the host's new non-financial dispatch are added.

Validation includes real disposable PostgreSQL creation/access/retry/rollback checks, original Owner/account/report preservation tests, compiled React form/permission/retry checks, actual workerd boundary tests, backend tests and three frontend builds. Chromium checks are explicitly isolated UI responses; production verification must not be inferred from these fixtures.

Do not apply the unrelated Railway staged deletion `c6a932e7-c076-43ca-9ebe-8b01d0d14f11`, restart production PostgreSQL, create production fixture accounts, transfer funds or change provider game services. Record terminal deployment status and actual live readbacks separately in `publication.json` after publication.
