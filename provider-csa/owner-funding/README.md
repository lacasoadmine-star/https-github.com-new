# Owner Maalgelinta

The owner opens **Maalgelinta**, enters an amount to add, reviews it and presses **Confirm**. The signed-in active owner is the only possible recipient. The existing To Agent and To Player transfer sheets spend the same canonical wallet balance. Agent, cashier and player sessions cannot access the funding API or see its menu entry.

`server/owner-funding.mjs` adds `/api/owner-funding` to the existing dedicated wallet service. It authenticates the original `sw_session` against the original sessions/users tables, checks the Agent origin on writes, validates decimal ETB amounts and confirmation, and records a canonical `admin_credit_allocation`. The existing clearing wallet, owner wallet, transfer, balanced ledger, funding, audit and notification records commit together. No schema migration, second wallet, automatic allocation or startup/predeploy credit command is used. Maximum per confirmation is 1,000,000,000 ETB; existing safe balance limits still apply.

The immutable request UUID is scoped to the authenticated owner and serialized with a transaction lock. Concurrent or later retries return the original receipt and current balance. Changed payloads with a used key are refused. The UI retains an uncertain request in session storage across reload/navigation until it is resolved; it stores no authentication secret. Canonical session, role and status are checked on every request.

`agent-entry.mjs` is uploaded as `owner-funding-entry.mjs` beside the six preserved Agent50 modules. The wrapper and UI patch retain their `owner-funding/` paths. The wrapper applies the existing private network/origin/rate gate and proxies only this exact endpoint to the existing wallet service. Other API routes are unchanged. It adds the menu/page to the final original Agent bundle after the existing presentation patches and uses the original balance refresh and transfer components.

Validation uses isolated PostgreSQL on loopback port 55432, database `funding_qa`:

```sh
node --test provider-csa/server/owner-funding.test.mjs provider-csa/owner-funding/agent-wrapper.test.mjs
node --test provider-csa/server/node-http.test.mjs provider-csa/server/operator-inspect.test.mjs
QA_PLAYWRIGHT_MODULE=/absolute/path/to/playwright/index.mjs node provider-csa/owner-funding/qa/browser-check.mjs /absolute/path/to/fixtures
```

The fixture directory contains `agent-app-live.js`, `superwin-live.html` and extracted CSS under `funding-assets/`. Browser checks use the original bundle with the patch and an isolated API/database, at 390px and 1280px. They verify review before posting, successful confirmation, original transfer sheet, no horizontal overflow, lost response/reload/retry once only, and an absent funding menu for agents. They do not perform production financial movements.
