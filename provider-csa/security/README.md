# Request security gate

This is a preflight gate for the **existing** Player and Agent handlers. It does not authenticate an account, create a wallet, authorize a withdrawal, or change a balance. Those decisions remain with the original canonical API and signed CSA adapter.

## Integrating the gate

Re-export `RequestSecurity` from `durable-entry.mjs` in the private Provider Worker. Create a SQLite Durable Object namespace and binding named `REQUEST_GUARD`. Configure these server bindings:

| Binding | Purpose |
| --- | --- |
| `REQUEST_GUARD` | SQLite namespace for `RequestSecurity` |
| `REQUEST_GUARD_SECRET` | Independent cryptographically random secret of at least32bytes; never reuse a financial secret |
| `CF_INTEL_ACCOUNT_ID` | Exact owning Cloudflare account |
| `CF_INTEL_TOKEN` | Account-scoped **Intel Read only** token; stored as an encrypted Worker secret |

Import `handleRequestGate(request,env)` from `gate.mjs`. It returns204 to continue the existing handler,403 for a positively identified disallowed network or foreign browser origin,429 for a rate limit, and503 for unavailable trusted edge/RPC infrastructure on APIs. It consumes no body and runs before protected browser routes. A204 is only permission to reach the original handler, never successful account authentication or wallet authorization.

The public dashboard and game HTML shell cannot authorize money or reveal an account. Cold/stale supplementary Intel lookups for these documents run under the actual Durable Object `ctx.waitUntil`, so the shell renders before a slow lookup finishes. If trusted edge metadata/RPC itself is unavailable, only GET/HEAD `/` and a single original `/games/<id>` document may continue; APIs and every mutation still refuse. The original handlers retain all session, role, amount, callback-HMAC, balance and transaction checks.

The parent invokes it over a **private service binding**, using an internal `https://gate` request URL with the original path, method and edge headers. The private Worker has no public workers.dev route. Do not expose a caller-supplied IP query parameter or trust `X-Forwarded-For`, `X-VPN`, country, ASN ownership or similar client fields as a clean-network signal.

A bodyless POST preflight must remove original `Content-Length` and `Content-Encoding` headers. If desired, copy the original declared length to `x-guard-content-length`, overwriting any caller-supplied value. That header is trusted only for the private `gate` hostname; direct public requests always use their actual Content-Length. That is an early declaration bound only; original handlers must still bound the bytes they actually read. The gate allows the site’s fixed Worker and owned custom-domain origins. Foreign-Origin unsafe browser requests and originless `Sec-Fetch-Site: cross-site` mutations are rejected before reputation lookup.

The exact POST `/api/csa/wallet` path bypasses user-network filtering, browser CSRF and rate limits, so accepted provider settlement/recovery cannot be interrupted by the visitor’s network policy. This **does not** bypass downstream raw-body HMAC authentication or transaction idempotency. Optional `REQUEST_GUARD_CALLBACK_PATHS` is a JSON array of separately confirmed exact signed callback paths; do not add broad prefixes or ordinary account operations.

## Internal authenticated reads

The Provider’s existing calls to the public Player `/api/me` and `/api/machine-session` would otherwise be rechecked under a shared Cloudflare server IP. `internalReadRequest(request,env)` returns a copy signed with the independent guard secret. It accepts only GET requests to those exact paths, with no query. The proof binds a30second timestamp, path, method and SHA-256 cookie digest. `handleRequestGate` recognizes a valid proof before network/rate checks. Forged, expired, changed-cookie or changed-path proofs fall through to the ordinary gate. It never bypasses the actual original backend login/session check, and it cannot authorize a financial route.

## Reputation and request limits

IP identity is an HMAC of the edge-provided `CF-Connecting-IP`. SQLite stores the HMAC-scoped object state, rate counters and compact verdicts, **not** raw client IPs, cookie/session values, passwords or Intel credentials. IPv4 and IPv6 representations are canonicalized before routing.

Both current `risk_type` and alternate `risk_types` response shapes are supported alongside `ip_lists`. Only Cloudflare Intel’s explicit `vpn`, `tor`, `anonymizer`, `open_proxies`/`proxy`, `malware` or `botnetcc` list classifications block. A cloud/hosting ASN, country, organization name or absence of a threat category is not substituted for VPN proof. Concurrent first requests to the same identity share one bounded1500ms read-only Intel request. API redirects never receive the token.

A clean result is cached for10minutes; a positive block is refreshed after1hour. During a transient Intel outage, previously verified clean evidence remains usable up to24hours; older/missing/corrupt evidence is explicitly **unclassified**, not a fabricated clean cache. An Intel outage no longer locks legitimate mobile visitors out of the site: rate-checked requests continue to the unchanged original account/API authorization. Known positive VPN/threat evidence remains blocked during the outage until a successful reclassification replaces it. A30second persistent retry cooldown and concurrent coalescing prevent a failing external lookup on every click. Only a fixed event and retry duration are logged, with no IP/session/credential.

This availability policy deliberately treats external IP intelligence as supplementary rather than mandatory account authorization. An as-yet unclassified VPN cannot be identified during an Intel outage; original authentication, request limits, origins and signed wallet protection remain enforced. Genuine refusals are English, branded Superwinn.net and contain no obsolete Somali network-check page.

Rates are per public IP and fixed minute:60 auth submissions,120 other mutations or600 reads, with a720 total ceiling. These are edge protections in addition to existing account-level protections; they are deliberately more generous than individual password/withdrawal limits because mobile users can share NAT. SQLite persists the active counters across object eviction/restart, and only one current rate row is retained.

**Limits:** No IP reputation source detects every VPN, residential proxy, new exit address or attacker. The implementation blocks known positively classified networks; it does not make an “unhackable” or100%VPN-detection claim. Original authentication, authorization, input validation, signed callbacks, transaction idempotency and operational monitoring remain necessary. Changes to this gate must not weaken those controls.

## Verification

- `node --test provider-csa/security/gate.test.mjs` uses real Node SQLite for focused protocol/cache/concurrency/origin/rate/secret-boundary checks.
- `node --test provider-csa/security/runtime-qa/runtime.test.mjs` runs actual Miniflare/workerd SQLite Durable Objects, WebCrypto and RPC, with full runtime shutdown/restart. It uses an isolated outbound Cloudflare Intel fixture and no live client IP or financial operation. Install the existing `provider-csa/withdrawal-code` development dependencies first if absent; the runtime suite intentionally reuses them.

The test-only runtime wrapper has inspectors and a controlled clock. The production entry exports neither inspector nor test clock. Evidence is under `evidence/`. Parent deployment/live checks remain separate from these isolated results.

Current focused and real workerd results are in `evidence/`. The availability regression deliberately suspends an Intel response and verifies that public Play HTML completes first. It also covers cooldown, absent/corrupt evidence, retained VPN blocks, rate durability and downstream unauthenticated wallet rejection. A24-hour inactivity alarm removes stored network state and reinitializes it safely on the next request. Fixtures use no live client IP or production financial operation.
