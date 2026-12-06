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

The homepage is forwarded through a service binding to the **existing** `superwin-player` Worker. Only its HTML `<head>` is augmented with the preferred Superwin title, meta description, canonical URL, WebSite JSON-LD, OpenGraph site name and PNG favicon. Games URLs, `/?view=games`, agent URLs and APIs stay on their original routes. The logo/favicon is a simple 96x96 Superwin lettermark, and may be replaced with a confirmed official brand asset.

Google chooses site names and snippets automatically; these signals do not guarantee an immediate change. After publishing, request recrawling of `https://superwinn.net/` in Google Search Console and allow processing time.

## Verification

- Cloudflare scripts and scheduled registration deployed
- `https://superwinn.net/` serves HTML 200 and the new WebSite structured data
- `/?view=games` remains on its previous Player Worker route
- favicon, robots and sitemap serve 200
- `/telegram/health` reports AI connected but Telegram unconfigured until token secret is added
- End-to-end Telegram messages and player-authenticated game operations were not tested; no wagering/account changes performed
