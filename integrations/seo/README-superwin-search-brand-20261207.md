# SUPERWIN public Search identity rollout — 7 December 2026

## Goal

Use **Superwin** consistently in Search/Chrome-facing metadata, Player and Agent entrance labels, titles, canonical links, and the existing branded favicon. Keep the production casino games, real-money Play, ETB wallet, sessions, agent permissions and three separate core Workers intact.

This release does **not** merge Player, Agent and Studio Provider into one executable. It attaches a dedicated presentation-only SEO edge around three public entrance roots, preserving all original service bindings and authentication boundaries.

## Live sites and canonical identity

| Public entry | Browser title | Site name | Canonical |
| --- | --- | --- | --- |
| `https://superwinn.net/` | Superwin \| Player Games | Superwin | `https://superwinn.net/` |
| `https://play.superwinn.net/` | Superwin \| Player Games | Superwin | `https://superwinn.net/` |
| `https://nextwin.superwinn.net/` | Superwin \| Player Games | Superwin | `https://superwinn.net/` |
| `https://agentsystem.superwinn.net/` | Superwin \| Agent System | Superwin | `https://agentsystem.superwinn.net/` |

The Player header and ETB ribbon now visibly use Superwin. The Agent login header also visibly uses Superwin. `www.superwinn.net` and `agent.superwinn.net` are protected by Cloudflare Access; the attempted exact-root presentation routes were removed after those domains could not pass public QA. **Do not bypass or weaken Cloudflare Access.**

The previously deployed exact-query 302 tracking redirects remain intact; the User-facing canonical Player URL is `https://superwinn.net/`. Search Console may take days or weeks to recrawl after metadata changes.

## Published versions and scope

- `superwin-player` original version `47492ca9-9cd4-4926-b597-5f0e2e2100b0`: **not modified**.
- `superwin-agent` original version `6957086a-127e-45ad-a786-b3c3cb054820`: **not modified**.
- `superwin-studio-provider` old version `5e621d52-e0f7-46b1-8dcc-5fd8e9ce1aa6` → **`9d93e633-437c-490d-8aba-0ba719f265da`**, 100% active: only five display/static assets changed (`brand.mjs`, `brand-shell.mjs`, `brand.css`, `brand-promo.svg`, `game.html`) and 3 cache-bust URL references in `worker.mjs`. Same 26 modules and 16 service/secret bindings, same game Dashboard and ETB readiness code. Exact patch and guards: `provider-display-brand.patch.mjs`.
- `superwin-seo-edge` old `3bbb85db-4c59-4627-99b3-977f42d40021` → **`2b67c2f9-8c0e-4438-9ec0-56230dbc98aa`**, 100% active: only `WebSite.name=Superwin` without alternate names and `site.webmanifest.start_url=/`. Same PLAYER service binding and existing homepage, favicon, robots, sitemap routes.
- New presentation-only `superwin-search-entrance-edge` version **`8e447da8-67f6-4636-9ea3-bdb5e373d322`**, 100% active, with two service bindings `PLAYER → superwin-player` and `AGENT → superwin-agent`. Preserves the original Request and HTML response's `Cache-Control: no-store/private` and CSP. **No new routes for /api, /games, deposits, withdrawals, authorization, or POST handlers**.

### New Cloudflare routes (individual rollback IDs)

- `agentsystem.superwinn.net/` → `5a901ebb80454d22a464233a9db64bc7`
- `play.superwinn.net/` → `be7c8de0abd54c9ab08146d30abea15e`
- `nextwin.superwinn.net/` → `07a47d06fa284f2381c987a11712e86a`
- Agent branding JS (same-origin; title and login brand text only): `agentsystem.superwinn.net/_superwin-brand.js*` → `d71896b0816b4e23a8052905cfe2762a`
- `agent.superwinn.net/_superwin-brand.js*` → `789da451274041fa9c6c9b064460f632` (does not bypass the host's Access policy)
- Same-origin favicon routes: `agentsystem.superwinn.net/favicon.png` → `1fe29095c8f64461b1e156b0acd8c410`, `play.superwinn.net/favicon.png` → `ddbdea2949344ba58631ea9e9f14fd88`, `nextwin.superwinn.net/favicon.png` → `99ce495028b04d10b3e38ccd31f89a5a`.

The staging QA routes and two superseded exact brand-script routes were removed. The root Player SEO route `superwinn.net/` still uses its original `superwin-seo-edge` Worker. Existing Worker wildcard routes remain active.

## Live regression results

Cloudflare Browser Rendering, mobile viewport 390×844:

- Apex Player, Player alias and Nextwin alias: HTTP 200, `Superwin | Player Games`, visible Superwin header, first 48 cards, identical first game `csa_58059`, no DEMO label, no JavaScript exceptions or 5xx.
- Agent System: HTTP 200, `Superwin | Agent System`, login brand Superwin, username and password inputs intact, no exceptions or 5xx; its HTML response retains `Cache-Control: private, no-store`.
- `/?view=games&utm_source=chatgpt.com` redirects to clean `https://superwinn.net/` (no tracking parameter in final URL).
- `WebSite` JSON-LD on apex says **Superwin** with no alternative name; `og:site_name=Superwin`; canonical points to apex. Player aliases point to apex canonical and Agent points to its legitimate login origin.
- `site.webmanifest` GET 200, `start_url='/'`. `robots.txt` and `sitemap.xml` GET 200. Original branded PNG favicon GET 200, **96×96**, same-origin served on aliases.
- `/api/csa/lobby` still reports **11,913** games: 48 first page, 9 final page. Load More renders **96** game cards without duplication in the sampled UI.
- Player game detail → **Play Now** issues exactly one `POST /games/csa_58059`, then the normal guest Player Login gate. No money/spins were spent.
- `/api/csa/wallet-status`: HTTP 200, ETB, `walletReady: true`.

**Not verified:** funded provider sessions and real-money SPIN across all 11,913 games; concurrency for thousands of active players; Google Search index changes or ranking (external and asynchronous). Google may choose a different site name if it has insufficient confidence, especially since other unrelated sites use the word *Superwin*.

## Emergency rollback (without resetting data)

1. Remove **only** new entrance-branded routes above; old wildcard Player/Agent routes then resume. Never delete the core Workers or their bound data.
2. Deploy `superwin-studio-provider` version **`5e621d52-e0f7-46b1-8dcc-5fd8e9ce1aa6`** at 100% to reverse the five display-only branding assets. Do not delete catalog KV or ETB wallets.
3. Deploy `superwin-seo-edge` version **`3bbb85db-4c59-4627-99b3-977f42d40021`** at 100% to reverse the home manifest and alternate-name preference only.
4. Recheck Player, Agent Login, 11,913 catalog, ETB readiness and Play Now guest gate.

No DB reset, new accounts, production credit, payment approval, or real-money SPIN were performed.
