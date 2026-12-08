# Agent dashboard: authenticated ZPLAY reference

This release replaces the Superwin Agent workspace presentation using the user's supplied recordings and the authenticated `https://agentsystem.admindigi.com/` interface inspected on 2026-12-08. It remains on the existing `https://agentsystem.superwinn.net/` host.

## Presentation

- Original ZPLAY PNG artwork, 53 original SVG glyph paths, and original Roboto variable font files. `reference-assets.mjs` contains public asset provenance and hashes; `Roboto-OFL.txt` accompanies the unchanged fonts.
- Rebuilt desktop/mobile navigation, header, cards, tables, filters, modal sheets, profile menu, account tabs, payment configuration and limit presentation.
- Product Report Agent/Player views and Details/Wallets, Performance Details/Additional, Commission Full View, account Details/Wallets and session details.
- Payment Requests and History use the recorded mobile field order, preserve exact identifiers and support actual ID, method, state and date filtering.
- Permissions map actual server booleans into the reference resource/action presentation. Unknown grants remain unknown.

### Mobile replacement, revision r15

- Rebuilt the mobile account heading, record cards, drawer active states, filter counts and account tab navigation from the original recordings and the authenticated reference.
- Wallets, Commission Plans and Sessions share local search/filter state between the mobile heading and desktop table. Each tab has independent columns, pagination, search and filters. No extra record toolbar appears under mobile account tabs.
- Payment Requests follows the original heading/tab/card order. Creation and Transaction date controls open a compact calendar over the existing Filters sheet, with From/To selection, time columns and the original presets.
- Mobile Permissions groups resources and their actions while preserving every server boolean, including distinct aliases. It does not copy another account's authorization levels.
- Desktop Agents and User Transactions keep the toolbar outside the white card; tabbed reports and Payments keep it inside. Report scope notes appear with expanded Totals.

### Live presentation corrections, revision r16

- Empty Creation and Transaction date ranges retain the exact `From — To` placeholder. Date formatting only replaces the separator in actual date values, including the calendar's accessible range label.
- Main report tabs override inherited margins and button heights: 38px on desktop and 36px on mobile, with the active underline at the bottom. Mobile main and account tabs stay on one horizontally scrollable row; desktop account tabs retain their 44px height.
- The drawer timestamp no longer inherits the older duplicate border. These corrections change only presentation and preserve the r15 data, action and authorization contracts.

### Mobile readability and sign-in corrections, revision r18

The release reconciles the concurrently published Agent version 97 (r17). Its added Player shortcuts are retained once with permission-aware visibility, and its broad mobile overrides are replaced by the measured rules below. The other 33 live modules and the four service/environment bindings were unchanged at reconciliation.

- Compared the live original mobile CSS and supplied phone recordings with the existing cascade. Standard card values, dates, identifiers and statuses now use 16px medium-weight Roboto; secondary card labels retain their measured 14px regular appearance. Full View values, navigation, filter selections and the primary action labels use the same stronger mobile scale.
- Mobile inputs and primary actions have 44px minimum height. The compact 38px filter/search surfaces retain 24px artwork and a larger transparent hit area. Record view actions use 24px glyphs. Ordinary card spacing is kept compact, including 40px minimum cell height.
- Limits and Configs inputs, section headings, checkbox labels, profile actions, calendar controls and search text no longer inherit undersized legacy values. The calendar time column takes 30% of its body. Desktop table geometry remains unchanged.
- The signed-out page now has the original split desktop composition and measured mobile spacing, with existing ZPLAY artwork. The retained original username/password form, authentication callback and logout handler continue to own credentials, errors, busy state and session handling.
- Players exposes Deposit and Withdrawal shortcuts to the existing transfer and ticket-code forms. The actions observe actual returned permission booleans and explicit denials; they do not grant any permission or change financial payloads.
- The existing Player presentation client preserves the withdrawal query intent when no native bottom navigation control is present. Reproduced guest flows now resume the original native Withdrawal form once after successful login, including the direct native Withdrawal choice and existing support/home shortcuts. Failed login leaves the original error handling in place; cancellation or choosing Deposit clears the continuation, including while the payment page is still mounting. Queued navigation cannot run after the services client is disposed. This frontend correction belongs to the existing Provider worker; it does not replace the Player worker or native payment runtime.

## Existing contracts

The wrapper changes only the Agent HTML, compiled Agent presentation and two exact same-origin font asset routes. All other requests and original Worker modules retain the existing handlers and bytes. The original authentication callbacks, financial requests, account data, Player games, database and service bindings are retained. The separate Player presentation update only repairs navigation to its existing native payment screen.

This presentation does not invent data or extend authorization. Unsupported reference fields show `—`. Only the existing three account-limit fields are editable by the Owner. The P2P Transfer flag is unknown when the existing API supplies no such flag. Pay Commission and Give Credit retain the existing Owner-only settlement/capacity semantics rather than substituting an ordinary transfer. Current scoped report totals are identified as available-record totals.

## Verification before release

- Existing baseline: all three frontend builds, 10 frontend tests and 9 backend tests using a disposable database passed.
- Candidate: 132 compiled React DOM checks across Agent and Owner passed, with zero console errors and zero write requests.
- Candidate: 11 workspace tests passed, including exact font hashes and GET/HEAD responses, strict existing CSP/cookie preservation, and unchanged API/authentication/financial/game forwarding.
- Focused helper checks: payment filters 10, product reports 6, permissions 6, Configs/Limits 7, and account record filters 5 passed. Together with the 11 workspace tests, 45 checks passed.
- Follow-up r16: all 132 Agent/Owner DOM checks passed, including both exact empty date-range labels, with zero console errors and zero write requests. The 11 workspace checks and 10 payment helper checks also passed again.
- Compiled r16 candidate SHA-256: `476f90f19c19732e3f75fc4a5293e560c5ddcd861b27613b2fd82fbaa47859b0`.

### Revision r18 verification

- All three frontend builds, 10 frontend regressions and 9 backend tests passed again. The backend tests used a disposable SQLite database with network attempts blocked; zero network attempts occurred.
- All 57 workspace/helper/login/navigation tests passed without skipped checks. The new login tests verify the original credential payload, password visibility, failed/successful authentication, Logout returning to the new wrapper, permitted Player actions and explicit permission denials.
- All 132 compiled Agent/Owner DOM checks passed without console errors or financial writes. The nine Player navigation regressions include retained native login success/failure, direct native entry, one-time Withdrawal continuation, cancellation, later unrelated login, switching to Deposit before and after payment-page mounting, and queued work after disposal.
- Original mobile CSS and supplied phone recordings supplied the font, control and spacing measurements. The final mobile cascade received an independent source review, including smaller screens, form inheritance, status text, radio/checkbox labels and touch areas. No new external mobile screenshot rendering was performed for this release.
- Compiled Agent r18 JavaScript SHA-256: `482f26ee8cf4cd5f866516d92a9c55e3b583ecfc4ca6f11d2009ec9b7447dfc4`.
- Player services r10 client SHA-256: `941a9554494c0fe88aabeaef9db46f175c06d60a7e9e34cf904f620b2a7f36d5`.

The DOM tests use isolated fixture records; they do not prove production payment settlement. Live browser validation follows deployment without submitting financial actions. The r16 corrections address tab geometry and date placeholder defects observed in the live r15 presentation.

## Running isolated checks

Install the dependency declared in `qa/package.json` in an isolated test directory. Set `AGENT_BASELINE_JS` to the exported pre-workspace Agent JavaScript, `AGENT_BASELINE_DIR` to the exported Worker modules and `AGENT_STATIC_BASELINE` to the captured same-origin styles. Run `node --test workspace.test.mjs` and `node qa/dom.test.mjs`. `AGENT_JSDOM` can point to the installed jsdom module. The QA server accepts fixture reads and rejects write requests.
