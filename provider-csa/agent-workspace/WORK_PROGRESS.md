# Current live release r19 — 8 December 2026

Latest user request replaces the earlier visual-only scope with readable mobile typography, the supplied white/cyan Agent login, visible disabled management controls for non-Owners, Owner management/permissions and separate Player/staff authentication. Public Player display name and metadata are exactly Superwin.

Code persisted on `fix/mobile-owner-isolation-20261208`, final code `57d70133e9db0ddd59ed9f8daea323344b5a9a37`. Agent99, Provider109, SEO8 and Search Entrance6 are each 100% active. All 439 original Primary Player modules/assets remain on version506. Exact public Player login/me/logout routes use the existing SEO edge; no game, callback, transfer, deposit or withdrawal routing changed. See release-mobile-owner-20261208.json for rollback IDs and exact new route IDs.

137 compiled React Agent/Owner checks, 23 portal/login/workspace checks, 34 existing helper checks, 32 retained Owner/finance boundary checks, nine Player navigation tests, nine isolated backend tests and all three frontend builds pass. Public mobile sign-in renders at360/390/430. Existing signed-in Agent session retained; nine management controls visibly disabled; original To Player deposit lookup opens. Player live shows11,913 games and separate phone/password autofill. No production financial submission or permission grant was used for QA.

Google's retrieved indexed title is still old and needs recrawling. Chrome may still suggest old saved passwords. Actual Owner permission saves were not exercised in production. Automatic approval rejected an optional compiled-HTML render payload; visual checks used only public live URLs instead. Do not replay historical credit tasks or replace existing game/account/ledger state.

---

# Agent dashboard correction — 8 December 2026

Continue the existing Superwin Agent System. The user wants exact reference behavior and mobile dimensions, not a new app or a renamed site. Keep Player, games, wallet, approvals, permissions and authentication unchanged.

## Candidate r12

Reference inspected live on agentsystem.admindigi.com: all main menu pages, eight account tabs, Configs/EPOS, Balance and Deposit/Withdraw lookup forms. Mobile reference comes from supplied 1000004807/4808 recordings. No reference financial submission was replayed.

The inherited form submit font was still 12px after r11. r12 makes its complete desktop/mobile typography explicit. Initial Agents no longer waits for operation and payment history requests; those read only on relevant pages. A refresh retains existing rows, with authorization failures still clearing data. EPOS duplicate headings and random weekday ordering are fixed; real translations are shown. Owner's original editor remains singular and keeps its original save contract.

Checks: 8 workspace tests, 106 isolated compiled-React UI checks for Agent and Owner, three frontend builds. Python backend suite cannot start without SQLAlchemy in this environment. No backend code changed.

## Still unverified or different

The reference live browser is desktop; mobile video measurements are not a claim that every live mobile screen passed. Not every report, permission control, calendar widget or backend feature is identical. Product Report still uses loaded game aggregates and lacks reference Agent/Player drilldowns. Reference private account values must never be copied into Superwin. Real money transfer, cashback settlement, reversals, Telegram administrator approvals and all-game paid play are not validated by these UI checks.

Only agent-workspace/ui.mjs and style.mjs are deployment candidates. Preserve the exact other 24 Agent modules and all four bindings. Read current deployment/hash manifest immediately before publish; do not overwrite concurrent edits. Player and Provider Workers are not deployment targets.

## 8 December 2026 — Agent r20 and ETB/Telegram integration

Agent now uses the generated Superwin wordmark with explicit dimensions and bounded rail/login layout. Existing sign-in handlers, owner permissions and financial actions are retained. The complete Provider deployment candidate and its launch-contract tests are in ../releases/etb-20261208; Telegram navigation/preferences are in integrations/telegram. All validation results and production limitations are recorded in that release note. Production readback evidence will be appended after activation.

The live Player login regression was traced to the role boundary verifying only sw_session while omitting the newly issued signed companion cookie. Confirmation now forwards the complete fresh cookie set; server-confirmed Player role, same-origin checks, host-only sessions and original login values are retained. A regression runs against the retained production presence gate. No Player Worker module, account, password, wallet or game is changed by this correction.
