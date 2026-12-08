# Agent dashboard correction — 8 December 2026

Continue the existing Superwin Agent System. The user wants exact reference behavior and mobile dimensions, not a new app or a renamed site. Keep Player, games, wallet, approvals, permissions and authentication unchanged.

## Candidate r12

Reference inspected live on agentsystem.admindigi.com: all main menu pages, eight account tabs, Configs/EPOS, Balance and Deposit/Withdraw lookup forms. Mobile reference comes from supplied 1000004807/4808 recordings. No reference financial submission was replayed.

The inherited form submit font was still 12px after r11. r12 makes its complete desktop/mobile typography explicit. Initial Agents no longer waits for operation and payment history requests; those read only on relevant pages. A refresh retains existing rows, with authorization failures still clearing data. EPOS duplicate headings and random weekday ordering are fixed; real translations are shown. Owner's original editor remains singular and keeps its original save contract.

Checks: 8 workspace tests, 106 isolated compiled-React UI checks for Agent and Owner, three frontend builds. Python backend suite cannot start without SQLAlchemy in this environment. No backend code changed.

## Still unverified or different

The reference live browser is desktop; mobile video measurements are not a claim that every live mobile screen passed. Not every report, permission control, calendar widget or backend feature is identical. Product Report still uses loaded game aggregates and lacks reference Agent/Player drilldowns. Reference private account values must never be copied into Superwin. Real money transfer, cashback settlement, reversals, Telegram administrator approvals and all-game paid play are not validated by these UI checks.

Only agent-workspace/ui.mjs and style.mjs are deployment candidates. Preserve the exact other 24 Agent modules and all four bindings. Read current deployment/hash manifest immediately before publish; do not overwrite concurrent edits. Player and Provider Workers are not deployment targets.
