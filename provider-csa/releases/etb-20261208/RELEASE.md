# Superwin ETB launch and account navigation — 8 December 2026

This directory captures the complete 30-module running Provider baseline at version 4522b6af-edad-497c-9acd-bd4ece360ac4, with the reviewed launch, Player authentication presentation and game-shell changes below. Keeping this deployable snapshot separate avoids replacing older runtime implementations in the repository. The baseline's bindings, Durable Object classes, storage and runtime flags are inherited unchanged.

Production overlays are worker.mjs, etb-session.mjs (new), play-shell.mjs, player-services/client.mjs and player-services/style.mjs. Every other deployed module remains byte-identical. Test files and this release note are not uploaded to Workers.

The session adapter requests ETB and requires the provider to confirm currency ETB, demo false and the same player. Conflicting launch URL currency/demo parameters are rejected. No currency, token, balance, game outcome or ledger value is rewritten. Simultaneous launches from the same browser/game/grant/device share only their pending operation; completed URLs are not cached. A read-only currency-status endpoint checks the provider account's enabled ETB currency and decimal precision without exposing settlement credit.

Player Sign In/Register links open the existing native form. Saved credential field names and submit handlers are retained. Password confirmation uses new-password autofill, each password has a Show/Hide control and mobile input targets are at least 48px. A signed-in session is not restarted by an auth link.

The Agent r20 update serves a 33 KB Superwin wordmark in bounded header, drawer and login boxes. The original sign-in, permissions, finance and game handlers are retained. The Telegram r13 update supplies 17 navigation buttons, persistent language preference, and retries failed delivery instead of acknowledging it as complete. Only an opaque hash and chosen language are saved in the dedicated preference namespace; no credential, balance or message body is stored there.

Validation: 137 compiled Agent/Owner DOM checks, 23 Agent/session-boundary tests, 12 Player auth/payment navigation tests, 23 ETB/provider-contract/Telegram tests, nine backend tests using a disposable SQLite database with zero production requests, and all three frontend builds. Provider fixtures cover SmartSoft and two other studios but do not establish production currency support for all 11,913 games. No production bet, financial transfer, registration or password change is performed by these checks.

The public catalog contains 11,913 games and 62 studios. Individual game currency capability is not present in that catalog. Some providers can reject unsupported game currencies or countries. Google crawl/index updates and ranking cannot be guaranteed by website metadata. The site's existing canonical, WebSite name and sitemap are retained as Superwin.
