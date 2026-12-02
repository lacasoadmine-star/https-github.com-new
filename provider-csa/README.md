# CSA games on the existing Superwin Player

Live: https://superwin-player.apdiy61.workers.dev/

The 2 December instruction supersedes the earlier combined catalogue: **only the11,913 CSA games are displayed**. All old game cards, old home promotions and separate legacy pair surfaces are hidden from the dashboard. Existing game endpoints, accounts, balances, history and services are retained. This is the same existing Player, not a separate gallery or dashboard.

The existing original card/detail/favourites/Play Now functions serve distinct `csa_` routes. The revised presentation has All Games/My Games, actual provider artwork, a swipeable feature panel, category circles, studio counts, search, favourites and48-card incremental rendering. It admits62 studios, including70 SmartSoft entries, according to the authenticated catalogue. Some provider genre labels are inaccurate (including SmartSoft slots categorised as crash); they have not been silently guessed or advertised as independently verified.

The older supplied video exceeded the32MiB attachment transfer limit and was not viewed. The two newer recordings (18.79seconds and23.04seconds,1080×2340, neither with an audio stream) were downloaded and their frames inspected alongside the screenshots and existing shell. No invented prize, winner or likes statistics were added.

## Current live state — 2 December 2026, Railway wallet activated

Provider credit is confirmed **202USD**, active, ETB, with the unchanged existing callback URL. The owner activated Railway hosting, and the dedicated CSA adapter is now live on the **same canonical PostgreSQL database**. It creates only `sw_csa` mapping/idempotency tables; existing accounts, wallets, balances, transfers and ledger remain authoritative.

- Player499 `4e4e1a12-73ee-4618-9e80-55b3c9ffa58e`, deployment `3bb0c5be-560d-4420-afb2-aed9e655b642`.
- Agent50 `2986c892-4e4c-41d6-88b1-e7d2e758f53c`, deployment `40de1447-daad-437a-9d95-581f3a6ac947`.
- Provider11 `df1b4636-bf70-4218-aefc-5a97bfb6d3b9`, deployment `de33a7ea-fea0-43e5-8a0c-9fb1308b5401` at100%. All13 code modules, other secrets/bindings, SQLite namespaces, exports and compatibility settings were compared unchanged before activation. Only the active wallet destination changed.
- Railway **superwin-csa-wallet-runtime** service `ff396b0b-c86b-410f-9bfc-d9288605b41a`; active deployment `5a27ebbd-1eaa-4d58-a0e9-b63a48289a5e`, SUCCESS. Source is pinned to `6134e4b13ac400c2d71b345422e0f93ab5edb250`, branch `work/csa-integration-20261202`, root `/provider-csa/server`, Dockerfile `Dockerfile`, Node22. Port3000 is explicitly matched to the generated domain. The first image was healthy internally but its external port did not match; the corrected redeployment is verified externally.

The sole active path is **existing Player `/api/csa/wallet` → Provider → dedicated Railway adapter → existing `sw_rebuild.wallets/transfers/ledger`**. Play Now uses the same original Player login and exact ETB balance, with no automatic authenticated-to-DEMO downgrade. The provider's own iframe supplies native artwork, sound and gameplay. Browser identity still requires the original session cookie; callback identity requires raw-body provider HMAC and an account-scoped DB mapping.

The adapter uses Railway references to the already configured `DATABASE_URL`, `CSA_KEY_ID` and `CSA_SECRET` on the native service. No database password was exposed, reset or copied into a client, and no public PostgreSQL TCP proxy was created. The old broad Function/runtime was not replaced. The failed empty Function attempt (`3184b75f-36ba-4432-a1bc-458feb578a6d`) created no environment configuration or deployment and was deleted. Its inactive unconfigured Cloudflare-wallet alternative was also removed after confirming zero bindings/public routes/references. This leaves one active backend. Unrelated November staged Railway changes remain uncommitted.

Verified live: dedicated `/health` returns200 `{service:"superwin-csa-wallet",walletReady:true,currency:"ETB"}`; existing Player `/api/csa/wallet-status` returns200 `{currency:"ETB",walletReady:true}`; unauthenticated real launch remains401; a signed **unmapped balance-only** probe returns HTTP200 `status:ERROR`, correctly refusing unknown identities. The active provider account still shows202USD and the exact existing callback. See `evidence/live-railway-wallet-activation.json`.

**Validation limit:** the current agent browser has no authenticated owner session. An actual known-player real provider launch, profile contact completeness and live ETB debit/credit settlement have therefore not been independently verified. The owner was asked only to refresh the already signed-in game and report its result; no password or renewed authorization was requested. No production wager, debit, credit or withdrawal was performed. All11,913 game IDs use this integration, but they have not each been individually launched. Required provider email/international phone information must come from the real account; it must never be fabricated.

### Faster existing dashboard and request security

The same All Games dashboard fetches48 real rows through `/api/csa/lobby`, searching/filtering all11,913 on the server. It no longer waits for a7.37MB full-catalogue response. Public-only page caching is bounded to6 pages/480KB/24hours; no account, cookie, balance, contact or launch state is stored in it. Search cancels stale requests, controls paint immediately, load-more appends stable cards and offscreen artwork loads on demand. Original detail/favourites/Play functions are unchanged. Controlled gzip slow-network comparison reduced catalogue bytes98.94% (317,450→3,360); this is a component fixture measurement, not production Core Web Vitals. Live phone/desktop checks confirm exact total,48 initial cards, original `/games/csa_69562` Play link and no full-catalogue request. See `qa/artifacts/dashboard-fast-report.json` and `evidence/live-fast-dashboard.json`.

Cloudflare Intel Read-only reputation checks block positively classified VPN/Tor/proxy/abuse IPs; origin checks and persistent per-IP rate limits protect the existing Player and Agent routes. A live actual-edge check returned204 before enforcement was activated. No ASN/country guessing is used. Known classifications are cached, cold requests coalesce, and24-hour inactivity alarms remove stored guard state. The CSA signed financial callback bypasses visitor network/rate checks so settlement can continue, while its downstream HMAC/account/idempotency checks remain mandatory. Narrow server-signed GET proofs permit only the original authenticated `/api/me` and `/api/machine-session` reads. No100%VPN or unbreakable-security claim is made. `security/README.md` documents limits and outage handling.

All original Player19/Agent4 bindings, static assets, exports, entry modules and compatibility settings were checked unchanged before activation. The multipart upload replaced only each task-owned wrapper:437 other Player modules and5 other Agent modules were streamed intact. The Player wrapper is1,118bytes.111 source/protocol/runtime/database checks passed, including actual isolated workerd private RPC/SQLite and19 real disposable PostgreSQL cases.24 controlled dashboard browser checks had already passed. No production wager, debit, credit or withdrawal was made.

## Earlier release history

- Player498 `bddf56b0-4510-44a4-b659-363cb238aaee`, deployment `138a9ad0-908b-4063-9e1f-3e04e40a4756` at100%.
- Agent49 `4a7a4c4b-0ede-4e5c-bc56-37e0b3682ad6`, deployment `e2a72a88-7511-4482-a4c2-3ea6694ce2fe` at100%.
- Provider6 `496fbb8d-c451-4995-a4f9-24d56578cc29`, private service binding; public routes remain disabled.
- Existing438 Player modules retained; only this task's own wrapper changed. That wrapper is929bytes minified, so the Worker stays below its existing source size limit. All prior Player bindings, exports, compatibility and static assets were checked unchanged. Agent preserves its previous handlers and gains the Provider binding.
- Provider image origin `https://cdn.imagesai.org` is narrowly added to the original document image policy. All other security directives remain intact.

## Withdrawal codes

`withdrawal-code/` supplies a SQLite Durable Object bridge for five uppercase letters. The **original canonical API** authenticates the same cookies, checks real assigned Agent policy, reserves ETB and settles payment. No second wallet or speculative ledger operations are shipped. The original Agent lookup, ID/amount/status and cash-paid confirmation remain authoritative. Legacy numeric tickets remain usable.

The bridge persists intent before the original financial POST, stores only encrypted original codes and HMAC verifiers, serializes retries, rate limits guesses and refuses to redispatch ambiguous financial mutations. New-ticket history translates registered codes. Codes expire after20minutes; authenticated ticket/history recovery can rotate them without reserving money again. `WITHDRAWAL_CODE_SECRET` is a server secret and must be retained across releases.

24 lightweight checks and6 real Miniflare/workerd cases (7 Node test entries) passed, including real SQLite/RPC/WebCrypto persistence across shutdown/restart,20 simultaneous requests causing one original reservation and5 simultaneous confirmations causing one original settlement. All financial activity used an isolated outbound fixture. Production smoke checks confirmed both UI patches,401 for unauthenticated requests,403 for foreign origins and normal login enforcement for history. No production withdrawal, cash payment or wager was executed; authenticated production financial acceptance remains unverified. Details: `withdrawal-code/README.md` and `withdrawal-code/evidence/`.

## Games and ETB activation

Play Now now reads the authenticated existing Player session and `/api/me` balance. Logged-in players use their exact canonical ETB minor-unit balance, with a separate account-wallet display in the game header. A real launch is selected only after the dedicated backend, configured callback and provider credit are verified. Anonymous players use the studio's clearly labelled free DEMO. A blocked logged-in player must explicitly choose Play Demo; a failed real launch never silently becomes demo. The provider's DMO is never presented as the player's ETB wallet. The studio's own iframe supplies UI, artwork, sound and gameplay.

The signed CSA wallet adapter in `server/` is implemented and tested for the original canonical PostgreSQL ETB wallet, sessions, transfers and ledger. It validates raw HMAC callbacks and deduplicates financial transaction IDs. Its source previously passed35 checks including19 disposable PostgreSQL cases.

The user explicitly approved the previously rejected Function replacement on2December. The exact current Function source was re-read and matched; The update tool acknowledged the reviewed98,265byte candidate, but **redeployment was refused because the Railway trial expired**. Fresh source readback still returns the original97,180character deployed Function, so the acknowledgement is not evidence of a saved or active change. The candidate remains prepared privately. No new runtime deployment or production CSA schema migration took place; this wallet adapter is not active. Current runtime remains the1December deployment `15737012-187e-46b3-99f7-854c26a02968`.

A subsequent authenticated provider check at01:50UTC on2December confirms the owner saved the exact requested wallet URL, active status and2USD credit. A signed balance-only callback returned401 `PLAYER_LOGIN_REQUIRED`; the existing native runtime still does not expose the CSA callback adapter. No money moved. The deferred200USD payment has not been initiated. The provider portal setting was saved by the owner from their own authenticated session. No password was supplied or bypassed. Configured callback URL is:

https://superwin-player.apdiy61.workers.dev/api/csa/wallet

Completion of real play still requires the minimal CSA wallet runtime to be deployed on an active Railway plan, a passing callback test, and sufficient prepaid credit. The latest attempt to replace the broad existing Function was rejected again by automatic approval review because of unrelated bundled runtime scope; it was not executed. Use the prepared dedicated adapter rather than retrying that full overwrite. It is not yet truthful to say that payment alone enables real play.

## Verification evidence

`evidence/live-r3-dashboard.json` records fresh direct live mobile/desktop checks:11,913 count, zero visible legacy entries, original header/navigation, loaded artwork, original detail/Play route and zero page/CSP errors. The actual Multi Hot40 launch reaches SmartSoft frame hosts. This is a sampled actual launch, not a claim that every one of11,913 provider games has been played. `qa/artifacts/dashboard-r3-report.json` records23 isolated presentation/browser checks; source and router tests are separate. The earlier standalone gallery remains historical and is not served as the current dashboard.

The unrelated historical root checks could not run in this checkout: `pytest` is absent and the root npm build names workspace directories that are not present. The actual shipped Provider build,18 source/router checks,23 dashboard checks and the withdrawal suites above passed. No unrelated app workspace was fabricated.

## Existing Player ETB Play Now correction — 2 December

Provider version7 `ca077e91-c857-4e7f-8a30-2cfdc49a6aba` is live through the same existing Player/Agent service bindings. No Player package/old game/account/ledger module was replaced. `/api/csa/play-context` reads the actual original login and canonical account balance; no balance is guessed or seeded. It opens real ETB only when the backend is truly ready, otherwise displays pending status with the account wallet. The account balance refreshes at most every30seconds while visible. Account contacts required by the provider remain actual email/international phone; missing fields produce a clear message.

The former viewer hardcoded `mode:demo`; this has been removed. Callback proxy failures now return documented HTTP200 `status:ERROR` rather than passing an internal401 or inventing a successful balance. Fresh live anonymous context/demo and unauthenticated real rejection are verified in `evidence/live-etb-launch-routing.json`; actual SmartSoft opening and sound choice are recorded separately. Logged-in real mode has16 isolated browser checks; live authenticated ETB use remains unverified and blocked by the undeployed backend.

A **dedicated** CSA-only Railway Function is prepared in `server/release/csa-wallet-standalone-r1.tsx` (14,754bytes). It contains no legacy/simulation game runtimes, uses the existing canonical database by Railway reference, and exposes only `/health`, `/api/csa/wallet` and `/api/csa/session`. Health is ready only after configuration and new CSA schema initialization succeed; failure leaves callbacks closed. Deployment configuration is `server/railway-standalone.json`. Both live creation and staging were refused by the expired Railway trial; no service was created.26 source/router checks,38 server checks including19 actual disposable PostgreSQL cases, and16 game-viewer browser checks passed. No production wager, debit, credit or withdrawal was performed.
