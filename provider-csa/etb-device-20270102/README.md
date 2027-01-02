# Superwin ETB launch and display

Use the integrated provider version 248 as the source for this transformation. The input is a private local JSON map of module names to exact source. Keep private bindings, account credentials and launch URLs out of this repository. The digest file records the reviewed source and output modules. Do not roll back over newer work.

Run `node assemble.mjs input.json temp-output strict` then `node verify.mjs /absolute/temp-output games-array.json strict`. The second input is a JSON array of public CSA game records. The check uses fixtures for all account, wallet, login and provider responses. The observation stage is only for verifying which registration fields the provider returns before activating strict mode.

- Only the stable account player ID and ETB go to CSA. The signed provider callback supplies the balance from the existing wallet in integer minor units. A launch never sets a balance. New sessions require the same player ID, real mode and ETB in the reply. The provider controls the inside of its cross-origin frame. The launch checks also examine explicit wallet, game, stake, display and balance currency fields in named response objects and URL parameters. The internal displaySignal classifies these extra fields as unspecified, conflicted or ETB as reported. A signal alone cannot certify the final screen. No rate or price is inferred.
- Mobile-capable games use the requesting device. Desktop-only games use the desktop profile. The display uses the dynamic viewport and safe areas.
- Historical winners use exact archived game IDs exclusively for display. The enabled catalogue and the existing launch authorization remain separate.
- Transient account lookups can recheck registration. An inactive account, wrong wallet URL or low provider credit remains blocked.
- The Railway change scopes the PostgreSQL row lock adjustment to a single Play state query. It leaves the wallet balance and financial row locks intact. A credit without a grant gets an additional bounded check for a matching paid round. The health sample for historical cashback is read only.

Retest real devices with operator-authorized test accounts. Compare the dashboard and the studio view for the same session and timestamp. A matching API reply cannot verify the studio's final rendered currency or any external conversion. Confirm rejected callbacks with the original provider history before any settlement action.

## Mobile game details and winner cards

The strict build adds a draggable small-screen sheet header, a guarded Play action, responsive styles, and stable winner targets during a horizontal swipe. Public archived results remain visible but cannot start a retired title through the results sheet. The existing login round trip, account sync, game controls, favorites and order of the surrounding dashboard are retained. The browser continues to use its original Play form. Only failed admission before dispatch can repeat once on the three named routes. A 403 or 429 is final. Old immutable assets keep their original version.

To run the optional DOM checks, use an isolated working directory, install jsdom 26.1.0 locally, and copy verify-dialog.mjs there. Use the exact assembled release path as the argument. Provide a reviewed snapshot of the current public lobby module at ui/existing.mjs and the public dashboard-catalogue module at ui/from-dashboard-catalogue.mjs. These include the additional production presentation transforms. The scripts must be trusted code. Supply recent public daily and monthly winner responses for this Ethiopia day/month at qa-day.json and qa-month.json with ten results per period. The tests stub network requests locally. These simulate pointer and form events and do not measure rendering on a physical phone.

Railway uses one-off deployments from this branch. The presentation changes are confined to this directory. Integrate the fixes before any future deployment from a different branch. Verify the new deployed SHA and Worker version first.

## Player wallet and Play handoff

The strict build also includes an account-wide ETB configuration check on the existing registration coordinators. It runs after a successful readiness result, outside the Play response, with a one-hour interval per resident coordinator. It records only the ETB status and precision category. Session observations include the public title ID, device, launch service class and match states. They contain no launch URL, token, player identity or balance.

New Play responses require a non-empty session ID. Conflicting play currencies and demo modes in explicit fields, query parameters and fragments are refused. Restored Play receipts still require the original authenticated heartbeat and pass the URL checks again. When the browser restores the Player app from its back-forward cache, the existing guarded account reader refreshes the wallet header. The Play selector coalesces repeated taps, ignores closed choices and waits for a superseded request before opening a newly selected game.

One studio view for SmartSoft game 69877 displayed USD despite an ETB launch response. The operator requested the standard Play Now sheet on every game and no custom caption. The title remains listed. This appearance change does not resolve or attest the native currency. Report any conflict to CSA before further real-money testing. Check the operator configuration for all studios, including initial stakes and supported bet levels. The documented CSA session request has no initial wager parameter. The wallet cannot infer an exchange rate or reprice a signed movement.

Set SW_CHECK_ALL_LAUNCHES=1 on the strict verification command to exercise a fixture POST and receipt reload on both device types for every public catalogue ID. This exercises the Superwin integration with simulated upstream responses. A real per-title acceptance run needs the provider's operator test environment. Use the current verify-dialog.mjs with the same isolated setup above for delayed, dismissed and superseded Play responses.

## Games touch and settlement review

The original display revision used a separate dismissible waiting state. The current Play revision keeps the game card visible until the verified URL arrives. A drag on a result does not open its game. Switching periods resets the Winners rail to its first card. On Games, downward scrolling near Load more calls the original pagination button. Explicit loading remains available. Short and canonical paths share the same recovery target. All three earlier asset revisions remain available. No new code is injected into the provider frame.

The wallet change in f3088ec restores signed zero-price free rounds to exact grant matching, recognizes the additional free_spin spelling for independent awards, and reports the current wallet on CSA callback replays after proving the original receipt. The status endpoint still describes the original posting. The incident check reads a bounded period of CSA history and compares gross amounts against public-game, player and round keys in the existing read-only pool. It expires after a day. Late, reversed or partial records need separate investigation. No aggregate is authority to issue a payment.

## Games viewport

The viewport change only versions dashboard-r3.css. On phone-sized Games pages with enough height it keeps the original promotions, wallet and date controls visible while browsing. A wrapped narrow account header leaves the date in normal flow. Only the previous immutable viewport revision hides the two preference buttons during submission. Verify the prior CSS remains byte-identical.

For the optional selector tests install tinycss2, cssselect2 and lxml in a disposable Python environment and run `python verify-viewport.py /absolute/temp-output`. These checks exercise selectors and breakpoints. They do not replace device tests for physical layout, accessibility zoom and third-party game UI.

### Player balance

The signed-in Player header, account and drawer share an exact ETB formatter. The existing profile request refreshes after a background tab becomes visible as well as a persisted restore. This change is independent of the launch payload, wallet processing, game frame, studio identity and the selected stake. Run `node verify-amount.mjs` for unit checks. The two optional arguments are the assembled release directory and a trusted snapshot of the previously served Player script.

### Play Now

The direct revision keeps the artwork, title, preference controls, Close, and the original Play Now button in place while a launch is pending. Only the submit button is disabled. Rapid taps share one request. A normal initial pageshow event cannot release that lock. An explicit retry clears the previous error message and keeps the scroll position. The direct game link uses the same Play Now label with an accessible ETB description. The studio URL, native audio prompt, help, stake options, balance, fullscreen permissions and gameplay stay under provider control.

For the complete local DOM test add the public games JSON as the second argument to verify-dialog.mjs. The test uses the real catalogue transformation, an isolated DOM, and stubbed responses. It opens every sheet, taps twice, checks the single request and game path, then returns to the list. It makes no provider requests and cannot confirm the rendered game or the first wager on a phone.

### Studio viewport

The game page loads studio-viewport.css on the new immutable URL. The approved provider URL and sandbox remain unchanged. The host uses the full safe area in normal document flow. It no longer specifies a maximum landscape width or forces a dark color scheme. The Superwin recovery controls require both a removed frame and a visible retry action. Never synthesize a studio logo, name, bet control or balance over the game.

Run `python verify-studio.py` with the same selector dependencies as the Games viewport tests. Pass the downloaded stylesheet as an argument to verify production. The full launch run checks that the fixture URL including its encoded query arrives intact in the single game frame. Source, route and selector checks cannot establish which native artwork a studio actually serves. Verify that separately on a provider-authorized device.
