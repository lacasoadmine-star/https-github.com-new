# SUPERWIN — active routes and safe cleanup inventory

Inspection date: **2026-12-07 (GMT+3)**. This is a read-only analysis of Cloudflare routes, Worker service bindings, and an anonymous mobile browser test. It does not authorize deletion of historical game resources or database records.

## Production routes that must remain

- `superwinn.net/*` → `superwin-player` (game catalog, Player login and live game paths)
- `play.superwinn.net/*`, `www.superwinn.net/*`, `nextwin.superwinn.net/*` → `superwin-player` (active aliases; **do not turn off without usage data and migration plan**)
- `agentsystem.superwinn.net/*`, `agent.superwinn.net/*` → `superwin-agent`
- `superwinn.net/api/*` → `superwin-player`
- `superwinn.net/`, `/robots.txt`, `/sitemap.xml`, `/favicon.png`, `/seo-title.js` → `superwin-seo-edge`
- `superwinn.net/telegram/*` → `superwin-telegram-support`
- Wildcard `*.superwinn.net/*` → `superwinn-api`; do not remove while any subdomain depends on it.

## Service-bound Workers that are not unused

The Player and Agent have explicit service bindings. In particular:

- `superwin-player` calls `superwin-studio-provider`, `superwin-engine-extension`, `superwin-library-100`, `superwin-fresh74`, and `superwin-native-presentation`
- `superwin-agent` calls `superwin-player` and `superwin-studio-provider`
- `superwin-studio-provider` calls `nextwin-player-inbox`
- `superwin-telegram-support` calls `nextwin-support-assistant`, which uses the provider Worker
- `superwin-seo-edge` calls `superwin-player`
- `zplay-new-player` has a dependency on `superwin-player`; its external users must be investigated before disabling.

Do **not** delete or disable these merely because their names are old. The `superwin-player` Worker contains **439 modules**, including binary animation/sound data that can be damaged by a text-only re-upload.

## Unrouted test scripts — not proven safe to delete

These had no custom domain routes and no inbound service binding in the route/binding inventory: `superwinn-demo-sandbox`, `zplay-casino`, `zplay-native-v7-test`, `zplay-native-v8-test`, `zplay-net`, `zplay-openai-test-v4`, `zplay-qa`, `zplay-video-player`, and `zplaybet-casino-demo`.

Absence from this inventory is **not proof** that somebody does not use a direct workers.dev preview URL. They are not a cause of current live Dashboard transfer weight simply because they exist. Keep them intact unless traffic and ownership can be verified.

## Verified catalog status

- **11,913 / 11,913** catalog entries enumerated across 249 pages (read-only).
- 11,913 unique `csa_*` IDs, all with provider game IDs and the matching `/games/csa_*` route.
- All listed as `available`; 62 studios with category counts matching the catalog.
- One anonymous `GET /api/csa/play-context?game_id=...` per studio: 62/62 HTTP 200, ETB currency, and `PLAYER_LOGIN_REQUIRED`. **Not** evidence of successful authenticated vendor game launch or a real-money spin.
- One anonymous `GET /games/csa_*` per studio: 62/62 HTTP 200, no server error.
- No real wallet, player identities or game spins were accessed.

## Navigational and performance findings

- Player Home, Games, Popular and Deposit render for anonymous visitors. Agent login renders independently.
- The Player's **Sports** button displays "Sports is not connected yet"; this is an intentionally unimplemented destination, **not an alternate functioning Sports Dashboard**. Do not treat it as a ready service.
- Hero game link and hidden per-card action links are separate UI structures. In a guest test the visible JetX Play sent exactly one `POST /games/csa_58059` and returned to Player authentication; a logged-in vendor session has **not** been tested.
- Player Support links still reference historical Telegram bots. Do not redirect them to `@SuperwinSupport_bot` while the new bot remains unconfigured; users could lose existing support.
- `nextwin.superwinn.net` can appear in search as duplicate catalog content. It must not be disabled or redirected without determining whether active sessions use it.
- A duplicate `dashboard-r3.css` tag was observed in Player Home and Games. **Patched only `dashboard-patch.mjs`** in active `superwin-studio-provider`: one link remains, and existing 16 bindings, Player login, Agent login and 48→96 catalog pagination passed checks.

## Safe production change and rollback

Production patch deployed at **2026-12-06 23:16:53 UTC**:
- Worker: `superwin-studio-provider`
- New version: `cbcf4a98-8879-4062-bd15-f624513d5ae9`
- Baseline/rollback version: `0dfb4337-ca5b-49f6-8fc3-58d55aabe9b9`
- Patched module: `dashboard-patch.mjs` only; all 25 other modules were uploaded unchanged
- Unchanged core version IDs: `superwin-player` `47492ca9-9cd4-4926-b597-5f0e2e2100b0`, `superwin-agent` `6957086a-127e-45ad-a786-b3c3cb054820`
- Reversal: deploy baseline version at 100% through the Cloudflare Workers Deployments API. Do not reset databases.

## Remaining requirements before claiming 11,913 playable ETB titles

Use an explicit non-real-money test environment or provider-authorized disposable test accounts, and validate real-money session establishment, game launch, UI activity and idempotent ledger operations without betting with real users' wallets. Source code and public unauthenticated endpoints alone cannot prove all 11,913 remote vendor game sessions work.

Google crawler status and displayed titles can only be confirmed definitively in Search Console; `site:` search and metadata checks are partial evidence. Keep the canonical main domain `https://superwinn.net/` and verified sitemap.
