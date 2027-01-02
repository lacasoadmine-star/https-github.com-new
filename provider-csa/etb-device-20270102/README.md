# Superwin ETB launch and display

Use the integrated provider version 248 as the source for this transformation. The input is a private local JSON map of module names to exact source. Keep private bindings, account credentials and launch URLs out of this repository. The digest file records the reviewed source and output modules. Do not roll back over newer work.

Run `node assemble.mjs input.json temp-output strict` then `node verify.mjs /absolute/temp-output games-array.json strict`. The second input is a JSON array of public CSA game records. The check uses fixtures for all account, wallet, login and provider responses. The observation stage is only for verifying which registration fields the provider returns before activating strict mode.

- Only the stable account player ID and ETB go to CSA. The signed provider callback supplies the balance from the existing wallet in integer minor units. A launch never sets a balance. New sessions require the same player ID, real mode and ETB in the reply. The provider controls the inside of its cross-origin frame.
- Mobile-capable games use the requesting device. Desktop-only games use the desktop profile. The display uses the dynamic viewport and safe areas.
- Historical winners use exact archived game IDs exclusively for display. The enabled catalogue and the existing launch authorization remain separate.
- Transient account lookups can recheck registration. An inactive account, wrong wallet URL or low provider credit remains blocked.
- The Railway change scopes the PostgreSQL row lock adjustment to a single Play state query. It leaves the wallet balance and financial row locks intact. A credit without a grant gets an additional bounded check for a matching paid round. The health sample for historical cashback is read only.

Retest real devices with operator-authorized test accounts. Compare the dashboard and the studio view for the same session and timestamp. A matching API reply cannot verify the studio's final rendered currency or any external conversion. Confirm rejected callbacks with the original provider history before any settlement action.

## Mobile game details and winner cards

The strict build adds a draggable small-screen sheet header, a busy indicator, responsive styles, and stable winner targets during a horizontal swipe. Public archived results remain visible but cannot start a retired title through the results sheet. The existing login round trip, account sync, game controls, favorites and order of the surrounding dashboard are retained. The browser continues to use its original Play form. Only failed admission before dispatch can repeat once on the three named routes. A 403 or 429 is final. Old immutable assets keep their original version.

To run the optional DOM checks, use an isolated working directory, install jsdom 26.1.0 locally, and copy verify-dialog.mjs there. Use the exact assembled release path as the argument. Provide a reviewed snapshot of the current public lobby module at ui/existing.mjs and the public dashboard-catalogue module at ui/from-dashboard-catalogue.mjs. These include the additional production presentation transforms. The scripts must be trusted code. Supply recent public daily and monthly winner responses for this Ethiopia day/month at qa-day.json and qa-month.json with ten results per period. The tests stub network requests locally. These simulate pointer and form events and do not measure rendering on a physical phone.

The current wallet release is the project's one-off Railway deployment of the parent commit. The presentation release changes only this directory. Integrate the fixes before any future deployment from a different branch. Verify the new deployed SHA and Worker version first.

## Player wallet and Play handoff

The strict build also includes an account-wide ETB configuration check on the existing registration coordinators. It runs after a successful readiness result, outside the Play response, with a one-hour interval per resident coordinator. It records only the ETB status and precision category. Session observations include the public title ID, device, launch service class and match states. They contain no launch URL, token, player identity or balance.

New Play responses require a non-empty session ID. Conflicting play currencies and demo modes in explicit fields, query parameters and fragments are refused. Restored Play receipts still require the original authenticated heartbeat and pass the URL checks again. When the browser restores the Player app from its back-forward cache, the existing guarded account reader refreshes the wallet header. The Play selector coalesces repeated taps, ignores closed choices and waits for a superseded request before opening a newly selected game.

One studio view for SmartSoft game 69877 displayed USD despite an ETB launch response. Its lobby and direct entry carry a warning. It remains listed. Remove the warning only after native ETB display is verified. Check the operator configuration for all studios, including initial stakes and supported bet levels. The documented CSA session request has no initial wager parameter. The wallet cannot infer an exchange rate or reprice a signed movement.

Set SW_CHECK_ALL_LAUNCHES=1 on the strict verification command to exercise a fixture POST and receipt reload on both device types for every public catalogue ID. This exercises the Superwin integration with simulated upstream responses. A real per-title acceptance run needs the provider's operator test environment. Use the current verify-dialog.mjs with the same isolated setup above for delayed, dismissed and superseded Play responses.
