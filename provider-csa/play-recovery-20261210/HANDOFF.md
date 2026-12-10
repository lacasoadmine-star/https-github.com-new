# Direct Play failure recovery — 10 December 2026

Continue the restored production baseline in `incident-restore-20261210`. Do not re-enable the withdrawn payment terms, two-Agent or withdrawal-playthrough gates. Preserve all original Player, Agent and Owner access, private wallet52, canonical ETB ledger, original login/session and financial processing. This change concerns failed game navigation only.

## Confirmed provider boundary

Fresh official signed read-only checks at01:44–01:45UTC confirm an active account, positive settlement credit, defaultETB, ETB enabled with two minor units,62 studios,914 enabled KA Gaming games including45916, and70 SmartSoft games. The correct SmartSoft slug is `smartsoft`. These checks do not prove paid rendering. The existing launch request and HMAC match the documented contract; no separate player-creation call or studio field is required. The API auto-creates its mapping on the first session.

Organic KA Gaming45916 attempts on the restored Provider136 still fail at official POST/v1/sessions withHTTP502 and16 bytes of text classified as a gateway error. The response occurs before launch URL parsing. The current allowlist accepts the documented official launch host; widening it cannot fix an upstream failure. The official docs list LAUNCH_FAILED502 as an upstream launch failure. No documented alternate real-money endpoint or control of that external service is available through our app.

## Smallest complete local change

Keep all35 Provider136 modules byte-identical and add only `recovery-entry.mjs` and `launch-recovery.mjs`. A real failed interactive HTML game response containing the exact application-generated Game unavailable heading returns303 to the original canonical Games dashboard. The provider call and real failure are still logged once. No uncertain POST is repeated and no demo/fake launch is substituted. APIs, JSON clients, successful redirects/iframes, original Login, invalid-origin/form refusals and known ended/expired grant pages retain their responses.

A short-lived HMAC notice, bound to the login and origin, lets the next lobby request display one truthful dismissible in-flow status. It clears only its own HttpOnly notice cookie. It does not grant access, change a session or wallet, or add another dashboard, popup or loading screen. A normal lobby visit cannot manufacture this server-confirmed notice. No Player identity, provider launch URL or token goes into a query string or notice.

## Financial findings

The read-only money audit found no proven duplicate-credit or extra ETB conversion defect. Original account-scoped transaction idempotency, raw-byte signatures, integer minor units and atomic ledger processing remain. The observed aggregate has zero movements without Round ID. Top Winners displays gross payouts; movement counts are not final win/loss probabilities. Official final outcome counts remain unknown without provider round closure. No forced4%/96% quota, retroactive payout cap, denial of valid official wins, new funding, account, wager or withdrawal mutation is introduced.

## Publication and limits

This document is the source review record; final version IDs, hashes, CI and live checks are recorded in `publication.json` after actual readbacks. Keep source pins and all16 bindings, SQLite exports, runtime settings and28 zone routes. Railway and the other Workers do not need a deployment for this change. The upstream provider failure is not repaired by navigation recovery. Every enabled paid title and20,000 simultaneous paid Players remain unverified. Do not claim complete provider recovery from a healthy catalogue or from this UI fix.

Published: Provider138 `ce67159d-2ea7-4f5e-b633-bf7d054fb269`,100% via `e7351dd0-6a63-46fc-b8c2-f9c57dda2604` at01:55:03UTC (04:55:03 Addis Ababa), source `9e49dcf58b14b9a0483fe53eb41d6e154ae1a37b`, full CI48451843197 SUCCESS.9 focused Node/actualWorkers cases and320/390/1280 Chromium failure-navigation checks pass; backend9/all3 builds pass. All37 module hashes,16 bindings/runtime and28 routes match the reviewed manifest; other Workers remain unchanged. Six live guest layouts, static recovery script/CSP, ETB health and original guest Login continuation pass. No production test account/wager or financial write occurred. Latest user direction is to stop additional testing and finish persistence; no further checks were started after that direction.
