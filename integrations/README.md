# Superwin support bot and site identity

This change keeps the Player, Agent, game engine, wallets, payment records, and existing Cloudflare routes intact.

## Telegram bot

Bot: https://t.me/SuperwinSupport_bot

Public webhook: `POST https://superwinn.net/telegram/webhook`

Public health: https://superwinn.net/telegram/health

Workers:
- `superwin-telegram-support`: isolated bot webhook, commands, buttons, multilingual safe handling, and scheduled webhook/commands registration
- `nextwin-support-assistant`: original support AI Worker, with a new authenticated `/tg-answer` endpoint; its original signed `/answer` and scheduled jobs are preserved

The AI bridge uses the same existing Cloudflare AI model via a private service binding. A shared `TELEGRAM_BRIDGE_SECRET` is stored in both Worker secret stores. The bot also holds `TELEGRAM_WEBHOOK_SECRET`. Neither secret is committed.

**Activation:** Since a bot token was pasted into a chat, regenerate it with BotFather's `/revoke` for `@SuperwinSupport_bot`. In Cloudflare > Workers & Pages > `superwin-telegram-support` > Settings > Variables and Secrets, add **secret** `TELEGRAM_BOT_TOKEN` with the regenerated value. Do not paste the new token in code, GitHub, or a chat. A cron trigger (`*/10 * * * *`) checks the official Telegram webhook and command list and registers them when a valid token is configured. Verify `/telegram/health` reports `configured:true`; then verify the actual Telegram `/start`, `/help`, `/games` and `/ai` flows.

Supported commands: `start`, `help`, `games`, `deposit`, `withdraw`, `account`, `balance`, `support`, `language`, `ai`. Links open the website, not backend finance actions. The bot must never receive passwords or OTPs, create credits, approve payments, or query a player's private balance.

If the AI backend fails, the bot replies with safe website navigation rather than exposing implementation error strings. This is error handling, not a bypass of provider safeguards.

## Google Search / website identity

Worker `superwin-seo-edge` is routed only at:
- `superwinn.net/` (exact homepage without query)
- `superwinn.net/favicon.png`
- `superwinn.net/robots.txt`
- `superwinn.net/sitemap.xml`
- `superwinn.net/seo-title.js` (CSP-compliant homepage title helper; not loaded on games routes)

The homepage is forwarded through a service binding to the **existing** `superwin-player` Worker. Only its HTML `<head>` is augmented with the preferred Superwin title, meta description, canonical URL, WebSite JSON-LD, OpenGraph site name and PNG favicon. Games URLs, `/?view=games`, agent URLs and APIs stay on their original routes. The logo/favicon is a simple 96x96 Superwin lettermark, and may be replaced with a confirmed official brand asset.

Google chooses site names and snippets automatically; these signals do not guarantee an immediate change. After publishing, request recrawling of `https://superwinn.net/` in Google Search Console and allow processing time.

## Verification

- Cloudflare scripts and scheduled registration deployed
- `https://superwinn.net/` serves HTML 200 and the new WebSite structured data
- `/?view=games` remains on its previous Player Worker route
- favicon, robots and sitemap serve 200
- `/telegram/health` reports AI connected but Telegram unconfigured until token secret is added
- End-to-end Telegram messages and player-authenticated game operations were not tested; no wagering/account changes performed

## Live catalog verification (December 7, 2026)

Read-only audit of all public `/api/csa/lobby?offset=N&filter=all` pages:
- 11,913 catalog entries and 11,913 distinct `csa_*` IDs.
- 249 paginated pages; 48 games on each full page and nine on the final page.
- Zero duplicate IDs, missing names, malformed `accountPath` launch routes or failed page requests.
- Twelve simultaneous read-only catalog requests returned HTTP 200; observed browser response times ranged from 111 to 722 ms.
- The Player dashboard displays 48 cards initially, then adds more on demand. This is pagination, not a game-count limit.
- Catalog integrity alone does not prove that every game can start an authenticated provider session or make a real-money spin; those require authorized integration QA.

Read-only test source: `integrations/qa/catalog-integrity.mjs`. Its `--full` option enumerates the entire catalog without changing accounts or game state.

Browser checks after SEO update:
- `https://superwinn.net/` HTTP 200, live browser title `Superwin | Player Games`, metadata, structured data and favicon present.
- `https://superwinn.net/?view=games` HTTP 200, existing games still populate.
- `https://agentsystem.superwinn.net/` HTTP 200, Agent login page still works.
- Player, Agent and provider core Workers were not changed for this bot/SEO update.
- A duplicate cached Dashboard stylesheet remains. Removing it requires a separate core-worker change and was deliberately excluded.

## Search/Chrome branding adjustment — 2026-12-07

- Official brand site name: `Superwin`; WebSite structured data now uses `alternateName: ['Superwin Games', 'superwinn.net']` rather than the old `Superwinnbet` variant.
- The SEO-only `superwin-seo-edge` Worker serves `/site.webmanifest` and sets a manifest link and brand-theme color on the canonical homepage.
- Browser URL: `https://superwinn.net/` renders `Superwin | Player Games`, and JSON-LD `WebSite.name=Superwin`, canonical, description, favicon, manifest, robots and sitemap all return HTTP 200.
- New `superwinn.net/site.webmanifest` route ID: `cb5ff051175041a78096bb877e583f0c`. Existing SEO Worker version before this adjustment: `7518f916-aeab-4915-8034-7d7f2d19d6de`; after: `3bbb85db-4c59-4627-99b3-977f42d40021`.
- A distinct presentation-only Games title fix (live provider Worker version `895d6d10-375d-4616-b6f0-b39c15034227`) renders `Superwin | All Games` and clean canonical `https://superwinn.net/?view=games`. Its code and rollback instructions are in `fix/superwin-games-seo-title-20261207`.
- **Google ranking and Chrome address-bar suggestions are not directly controlled by the site.** Google Search Console URL Inspection is required for an owner-initiated recrawl; Google decides when results update.
- These search-branding updates do not change live Player/Agent/ETB wallet code.
