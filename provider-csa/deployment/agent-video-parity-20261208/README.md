# Superwin Agent — mobile parity patch, 8 December 2026

This branch records the three changed modules from the live Agent Worker. The
source shown under `agent-workspace/` is an **exact snapshot of changed modules**,
not a standalone Worker: the existing 23 other modules are required for deployment.

## References inspected
- `1000004807.mp4`: ZPLAY reference (Agent, Payments, Reports, filters and bets).
- `1000004808.mp4`: ZPLAY reference (profile, transfer flow, account details, reports and drawers).
- `1000004814.mp4`: current Superwin Agent faults (User Transactions, Find By/Transfer To Player, drawer and login).

## What changed
- HTML wrapper for the **Agent portal only** removes five stale Player-only resource
  tags. The last stale `modulepreload` caused `dashboard-r3.mjs` HTTP 404.
  All legitimate Agent JS, CSS and network/API requests remain intact.
- Transaction Group ID stays **exactly the original server value** but displays
  with an ellipsis on mobile; its full value is present in the title/focus and
  copy action. This prevents the long CSA ID from expanding record cards.
- Mobile styles for sheets, fields, text, action button sizes and transitions
  follow the supplied reference, with reduced-motion support.
- Account menu adds ETB Currency and Notifications access alongside Profile,
  Language and Logout. No wallet, role, permission or session changes.
- Superwin branding stays Superwin, not ZPLAY.

## Cloudflare deployment
- Worker: `superwin-agent` only.
- Live 100% version: `55aaa421-1e34-47f2-8b4f-54ab4e51a700`.
- Deployment: `6c71a08a-d6ac-4d0b-9cad-653f208f97c7`.
- Baseline version for emergency rollback:
  `00eda7e6-a5af-49e7-9187-959056ae8d20`.
- Preserved: 26 modules, 4 Worker bindings
  (`API_ORIGIN`, `M40_PLAYER`, `PORTAL`, `STUDIO_GAMES`);
  Agent auth and every financial API path unchanged.
- `superwin-player` and `superwin-studio-provider` were **not deployed** by
  this Agent fix.

## Verified live browser checks
Agent at `https://agentsystem.superwinn.net/`:
- HTTP 200 at 360×844, 390×844 and 430×844.
- Login form visible with Username and Password.
- `agent-workspace-20261208-r10` loaded.
- No Player-only 404 asset requests and no JavaScript page errors.

Player at `https://superwinn.net/?view=games`:
- HTTP 200; 11,913 catalog items reported, 48 first-page cards visible.
- JetX detail panel opens.
- `/api/csa/wallet-status`: HTTP 200, ETB, walletReady true.

**Not verified:** authenticated Agent pages with real records, transfers,
permissions, logged-in ETB spins, or exact pixel-perfect equivalence of all
screens. These require an authorized QA session; no production payment,
wallet credit or spin was performed.
