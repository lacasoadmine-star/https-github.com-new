# Owner planning verification — 23 December 2026

The Owner planner extends the existing System Management page and its existing
`/api/control-center?section=owner-plan` route. It uses the current authenticated
Lacaso Owner, the existing audit table, integer minor currency units and versioned
updates. It creates no production account, wallet, table, payment or game result.

The source base is the Railway wallet's observed deployed commit
`9a22467b343da1dec89308c6f6f9b68d790a7b7c`; the first candidate was `4ed9a253`.

## Repairs made during verification

- Docker now copies the new `owner-plan.mjs` dependency. Without it, the first
  candidate would fail on startup despite its four unit checks passing.
- Defaults use 1,000 ETB Win Time and 1,000 ETB other operating costs. The combined
  2,000 ETB forecast returns 2,150 ETB profit at 95% RTP and a 17% positive-GGR fee.
- The UI requires a valid planning response before displaying the plan.
- The Agent patch changes only its two existing presentation modules, preserving
  every other active module. It fails if current source anchors changed. Never
  use the older five-Worker enhancement builder to publish this feature.

## Verification completed locally

- 45 Node tests, including actual PostgreSQL 18.1 transactions, concurrent same-key
  replay, stale revision conflicts, Owner authorization, restart persistence,
  existing financial and deposit regressions, planning button flows and the
  selective Worker patch. No test used the production database.
- Nine existing backend tests using a disposable SQLite database.
- All three existing frontend builds: Player, Agent and Admin.

## Remaining release boundary

The Cloudflare connection currently exposes a different account with no Workers.
The original Superwin account remains unavailable, and the browser is at sign-in.
Live Worker modules, bindings and deployment metadata must be read again after
access is restored before publishing the selective Agent patch.

The planner's start/pause/resume/stop records manage saved planning state. They do
not install a background enforcement job or automatically change Win Time,
cashback, commissions, gameplay or payouts. This release is not a 24/7 financial
automation engine. All percentages, including 98%, remain forecasts.

SPIN/STOP acceleration and paid play across all provider titles have not been
implemented or verified by this planning change. Official provider results and
all existing wallet and callback protections remain independent.
