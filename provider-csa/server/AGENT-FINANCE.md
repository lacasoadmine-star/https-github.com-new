# Agent finance and support release — 5 December 2026

The original Player, Agent, PostgreSQL accounts, provider results, game sessions, assets and wallet remain authoritative. No administrative credit allocation is replayed. The existing Owner funding page still permits at most 10,000,000,000 ETB per request; existing actual balances and ledger entries are retained.

## Commission and permissions

`GET/POST /api/agent-operations` uses the existing `sw_session` authentication and canonical account rows. Agents and cashiers can read their own balances and approved facilities. Only an active Owner can change commission plans, approve commission payments, publish a promotion or grant a credit facility. The native API also prohibits Agent account creation and account blocking; deposits and withdrawals retain their existing hierarchy checks and granted limits. Existing Owner-funded credit can still fund legitimate cash operations.

A PostgreSQL AFTER INSERT trigger records commission for a completed staff-to-Player deposit, direct Player-to-staff withdrawal, or settled Agent cash payout. Holds, refunds, Owner funding, unverified bank deposits and game payouts do not earn commission. The accrual shares its source transaction and rolls back with it. Default rates are deposit 800 bps and withdrawal 500 bps. Integer minor-unit arithmetic floors each individual commission to a cent. GMT+3 defines daily totals. An appended policy applies only to future transactions; recorded earnings retain their accepted rate.

Pending earnings are not spendable money or additional loan capacity. An Owner explicitly approves payment from their existing available wallet. Row locks, source uniqueness and a request key prevent duplicate payouts. Each payment has two canonical ledger legs, an immutable settlement receipt and an audit entry. The Agent balance menu displays spendable balance, approved available credit line, credit outstanding and pending commission distinctly.

The migration's activation time is a permanent boundary. Existing commission plans can settle their original pre-boundary sources. New sources use the daily commission ledger. A database guard prevents an old in-flight process from paying a new source through the old commission path. No historical transfer is retrospectively commissioned, and old paid commission items are retained.

## Payments and Telegram

Website and bot show Telebirr 0999999138 and CBE Birr 0986227776, account holder Mustafa Maxamed Daahir. Verification uses the existing server-side Check.et API key. Receipt identity, official completion, ETB amount, recipient, sender when applicable and date must agree. Pasted SMS is an input, never payment proof. Verified receipts and the original canonical deposit transaction remain idempotent. Reused provider receipts require reconciliation instead of additional credit.

Current Check.et references: https://docs.check.et/api-reference/verify and https://docs.check.et/api-reference/overview. `GET /api/v1/banks` was used for a read-only live key check. A successful key check does not establish that a real deposit arrived.

The existing Telegram bot and webhook remain in use. Commands and inline buttons cover games, deposit, withdrawal, balance, transactions, bets, profile, language, promotions and help. Private account data comes only from the existing expiring website link token and a private Telegram chat. English is default; Somali is opt-in. All customer-facing links open the Nextwin Player website. The assistant identifies itself honestly if asked. It cannot alter accounts, approve payments or create game results.

`nextwin-support-assistant` is prepared as an HMAC-authenticated Workers AI service. Automatic approval review blocked installing its new dedicated secret in Cloudflare; this optional model service is not live pending explicit destination-specific approval. The ordinary bot commands and support menu work independently. Its secret stays in native API environment and Worker secret bindings. The model receives a bounded question with common private identifiers removed, no session, balance, receipt or API key, and no financial tools. Database work commits before a model call; model failure falls back to the ordinary support menu.

Promotions are published explicitly by the Owner to linked, active, subscribed Players through the existing notification outbox. Muted accounts are excluded. A campaign key prevents repeated publication. The bot supports `/subscribe` and `/unsubscribe`; it does not invent winners, bonuses or referral rewards.

## Mobile and public URL

The existing native renderer gains a balance and commission page, daily cards, scoped Owner forms, searchable records and transaction details. Owner-only navigation and account-edit controls are removed for Agents. The new forms use independent request locks and retain keys across uncertain retries.

Dashboard documents use a device-width, fixed initial-scale viewport, touch pan controls, 16px form inputs and 44px targets. Native game documents and provider execution are retained. The long public Player Worker dashboard redirects to https://nextwin.superwinn.net/ with the path/query preserved. API endpoints, service bindings, game assets and callback routes remain running on the original Worker.

The six supplied December 5 reference recordings were reviewed from beginning to end using one-second frames and targeted UI inspection. References show collapsible totals, side navigation, bottom sheets, payment/history tabs, commission reports, private bot menus and stepped deposits. Reference accounts, balances, chats, credentials, other brands' promotions and unsupported rewards are not copied into the application.

## Verification

Run `npm run build` in this directory, then `npm test` with the disposable PostgreSQL test databases. Set `NEXTWIN_NATIVE_QA_MODULE` to the privately prepared original native module for `agent-operations.test.mjs`. Run the edge tests under `../deployment/agent-release.test.mjs`, `../owner-funding/*.test.mjs` and `../support-assistant/worker.test.mjs`.

Fixture settlements demonstrate the actual PostgreSQL and HTTP/browser pipeline; they are not a real cash delivery or authenticated production provider round. Production checks must report that distinction. Never insert production test money, fake bank receipts or provider outcomes to claim a successful live round.
