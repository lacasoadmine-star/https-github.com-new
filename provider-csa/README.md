# CSA games on the existing Superwin Player

Live: https://superwin-player.apdiy61.workers.dev/

The 2 December instruction supersedes the earlier combined catalogue: **only the11,913 CSA games are displayed**. All old game cards, old home promotions and separate legacy pair surfaces are hidden from the dashboard. Existing game endpoints, accounts, balances, history and services are retained. This is the same existing Player, not a separate gallery or dashboard.

The existing original card/detail/favourites/Play Now functions serve distinct `csa_` routes. The revised presentation has All Games/My Games, actual provider artwork, a swipeable feature panel, category circles, studio counts, search, favourites and48-card incremental rendering. It admits62 studios, including70 SmartSoft entries, according to the authenticated catalogue. Some provider genre labels are inaccurate (including SmartSoft slots categorised as crash); they have not been silently guessed or advertised as independently verified.

The supplied video exceeds the32MiB attachment transfer limit and was not viewed. User screenshots and the real existing shell were used as visual references. No invented prize, winner or likes statistics were added.

## Live release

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

Play Now opens the studio's own free **DEMO**, clearly labelled. Its frame supplies the original studio UI, artwork and sound. Demo currency is not presented as the operator's ETB balance. Real-money launch remains guarded while seamless-wallet activation is incomplete.

The signed CSA wallet adapter in `server/` is implemented and tested for the original canonical PostgreSQL ETB wallet, sessions, transfers and ledger. It validates raw HMAC callbacks and deduplicates financial transaction IDs. Its source previously passed35 checks including19 disposable PostgreSQL cases.

The user explicitly approved the previously rejected Function replacement on2December. The exact current Function source was re-read and matched; The update tool acknowledged the reviewed98,265byte candidate, but **redeployment was refused because the Railway trial expired**. Fresh source readback still returns the original97,180character deployed Function, so the acknowledgement is not evidence of a saved or active change. The candidate remains prepared privately. No new runtime deployment or production CSA schema migration took place; this wallet adapter is not active. Current runtime remains the1December deployment `15737012-187e-46b3-99f7-854c26a02968`.

A subsequent authenticated provider check at01:50UTC on2December confirms the owner saved the exact requested wallet URL, active status and2USD credit. A signed balance-only callback returned401 `PLAYER_LOGIN_REQUIRED`; the existing native runtime still does not expose the CSA callback adapter. No money moved. The deferred200USD payment has not been initiated. The provider portal setting was saved by the owner from their own authenticated session. No password was supplied or bypassed. Configured callback URL is:

https://superwin-player.apdiy61.workers.dev/api/csa/wallet

Completion of real play still requires the minimal CSA wallet runtime to be deployed on an active Railway plan, a passing callback test, and sufficient prepaid credit. The latest attempt to replace the broad existing Function was rejected again by automatic approval review because of unrelated bundled runtime scope; it was not executed. Use the prepared dedicated adapter rather than retrying that full overwrite. It is not yet truthful to say that payment alone enables real play.

## Verification evidence

`evidence/live-r3-dashboard.json` records fresh direct live mobile/desktop checks:11,913 count, zero visible legacy entries, original header/navigation, loaded artwork, original detail/Play route and zero page/CSP errors. The actual Multi Hot40 launch reaches SmartSoft frame hosts. This is a sampled actual launch, not a claim that every one of11,913 provider games has been played. `qa/artifacts/dashboard-r3-report.json` records23 isolated presentation/browser checks; source and router tests are separate. The earlier standalone gallery remains historical and is not served as the current dashboard.

The unrelated historical root checks could not run in this checkout: `pytest` is absent and the root npm build names workspace directories that are not present. The actual shipped Provider build,18 source/router checks,23 dashboard checks and the withdrawal suites above passed. No unrelated app workspace was fabricated.
