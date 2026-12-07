# SUPERWIN — Canonical public Player URL (December 7, 2026)

## Scope and protection

The user needs one working public Games dashboard and one consistent searchable public brand URL, without changing any authenticated gameplay, money, Player/Agent sessions, or security boundaries.

The Player homepage `https://superwinn.net/` and `https://superwinn.net/?view=games` were verified in mobile Playwright to render **the same first 48 game IDs** with GAMES as the active navigation tab. The root URL is already indexed with SEO metadata `<title>Superwin | Player Games</title>`, `og:site_name=Superwin`, canonical `https://superwinn.net/`, `WebSite.name=Superwin`, favicon, robots and sitemap. The query alias had the inconsistent title `Superwinnbet games` and no canonical metadata.

To avoid redeploying the risk-sensitive Player / Studio Provider or changing any game button, a **Cloudflare Single Redirect** was deployed in the `http_request_dynamic_redirect` zone phase to normalize exact PUBLIC entry aliases.

## Active rule

- Ruleset ID: `7b68351b95a84ee7821d5cc3436bfae1`
- Rule ID: `a32f998d6bac401d93b5d67cbb4b5854`
- Reference: `superwin_public_game_links_to_root_20261207`
- Status: enabled
- Action: **302 temporary redirect** to `https://superwinn.net/` with the original query string discarded.
- Filter: only `GET` or `HEAD`, `http.host == superwinn.net`, `http.request.uri.path == /`, and an exact query string in this allowlist:
  - `view=games`
  - `view=games&utm_source=chatgpt.com`
  - `utm_source=chatgpt.com&view=games`
  - `utm_source=chatgpt.com`

**No broad wildcard redirect.** URLs containing `return_to`, login tokens, game filters, additional query parameters, or any POST requests do NOT match. Other origins including `play.superwinn.net`, `agentsystem.superwinn.net` and paths such as `/api/`, `/games/`, `/telegram/` are untouched.

The rule uses a temporary **302**, so clients do not cache a permanent redirect during this reversible release.

## Validation

- A separate QA redirect was created and browser-tested first. It was removed after validation to keep only the needed production rule.
- `/?view=games`, `/?view=games&utm_source=chatgpt.com` and `/?utm_source=chatgpt.com&view=games` each returned a 302 to `https://superwinn.net/` in a live 390×844 Playwright browser.
- All three final pages rendered `Superwin | Player Games`, the same first 48 games, `og:site_name=Superwin` and no JavaScript exceptions.
- `/?view=games&return_to=%2Fgames%2Fcsa_58059` did **not** match the redirect. This is critical: the Player Login return path must be preserved.
- Guest JetX via `/` and the original `/?view=games` entry both opened the existing details sheet and then issued **exactly one POST to `/games/csa_58059`** when Play Now was clicked. In both cases the established Player Login gate remained active.
- The original `superwin-player` Worker, `superwin-agent` Worker, `superwin-studio-provider` Worker, and Railway databases/backends were **not modified or redeployed** as part of this URL normalization.

## Timeout safety

The code audit found `AbortSignal.timeout(15000)` for external provider calls, 4s health checks / 7.5s wallet backend calls, and a 25s UI retry/abort timer. **These were NOT disabled**, since expiry controls and timeouts for external money operations should not be removed without an authenticated reproducible incident. The change does not force any new timeout or sign out any Player. Real-money SPIN testing requires an approved QA Player and an authorized provider session; no real bets or production ledger mutations were made.

## Rollback

Disable **only** rule `a32f998d6bac401d93b5d67cbb4b5854` in Cloudflare `http_request_dynamic_redirect` ruleset `7b68351b95a84ee7821d5cc3436bfae1`. Leave existing Worker route bindings, Player/Agent/Studio Provider versions, real-user sessions and wallet database unchanged. After rollback, `/?view=games` should return the original content directly.

No Chrome/Google Search top-ranking position is guaranteed. Google controls recrawl timing and its site-name selection.
