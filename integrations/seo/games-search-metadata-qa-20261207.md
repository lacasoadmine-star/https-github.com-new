# SUPERWIN Games title and Search identity — 2026-12-07

This surgical presentation-only change corrects the browser/JS-rendered Search identity on `https://superwinn.net/?view=games`, including marketing parameters such as `utm_source=chatgpt.com`. The existing `superwin-seo-edge` remains responsible for the main domain home page; this new change affects only the Games view.

## Live deployment and rollback

- Worker: `superwin-studio-provider`
- Rollback baseline Worker version: `ca541c87-8ed4-4244-bc8b-6bb4d76ab7e1`
- New live Worker version: `895d6d10-375d-4616-b6f0-b39c15034227` at **100%**
- New immutable asset revision: `games-brand-20261207-r4`
- Entire 26-module source manifest retained. All 19 assets retained. All 16 bindings preserved.
- Only the Games dashboard JavaScript body gains a short metadata helper; `worker.mjs`, `play-shell.mjs` and `dashboard-patch.mjs` have versioned asset URLs updated to avoid serving stale pages.
- `play-context.mjs` remains byte-for-byte unchanged. Existing CSA wallet URL compatibility, active provider account checks, credit requirements, login/session checks, authenticated gameplay and HMAC rules remain in place.
- `superwin-player`, `superwin-agent` and Railway runtime were **not** deployed in this change.
- Rollback if needed: deploy the **single baseline version above** at 100% in Cloudflare (do not reset the database).

## Verified changes

On the public Games URL, including `?view=games&utm_source=chatgpt.com`:

- `document.title` is now **Superwin | All Games** instead of **Superwinnbet games**.
- Canonical link is `https://superwinn.net/?view=games`, with tracking parameters excluded.
- `meta[name=description]`, `og:site_name=Superwin`, favicon and `site.webmanifest` are present.
- New Games JS asset revision loaded; first 48 cards rendered; no page JavaScript errors or 5xx requests.
- Main domain homepage remains `Superwin | Player Games`, with home `WebSite` JSON-LD, favicon and sitemap.
- Agent Login returned HTTP 200 with password input and no JavaScript error.
- ETB wallet status returned HTTP 200, `currency=ETB`, `walletReady=true`.
- Mobile browser Play clicks: JetX `csa_58059`, BalloonX `csa_69184` and `csa_64946` from the second catalog page each sent **one matching POST** without opening an intermediate details dialog. Anonymous Player Login continues to be required.

## Google Search expectations

This adjustment gives Google's JavaScript renderer and browser tabs a consistent preferred site/page name. Google Search chooses when to recrawl and which title/site name to display; a result can remain stale for days or weeks. It does not guarantee an immediate first-place result or a Chrome address bar suggestion. Use Google Search Console URL Inspection to request a recrawl of `https://superwinn.net/` and `https://superwinn.net/?view=games` from a verified site-owner account.

This is a display/metadata QA change, not an authorized real-money SPIN test across 11,913 games.
