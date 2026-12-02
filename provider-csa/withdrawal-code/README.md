# Existing-wallet withdrawal codes

The deployment candidate is the Cloudflare Durable Object bridge in `durable-bridge.mjs` and `durable-entry.mjs`. It wraps the **existing** canonical withdrawal API; only that API reserves ETB and settles cash. The bridge does not create another wallet, choose an Agent, replace the operator's limits, top up funds, or implement a second money ledger.

`ui-patch.mjs` narrowly patches both recovered existing Player and Agent bundles: five letters (or a legacy five-digit ticket), uppercase normalization, and final **Confirm** wording. Existing Player ID validation is preserved. It throws if any original anchor has changed.

## Cloudflare integration

Export `WithdrawalCodes` from `durable-entry.mjs` in the existing Provider Worker. Add a `WITHDRAWAL_CODES` binding to this class and a `new_sqlite_classes` migration. Set encrypted secret `WITHDRAWAL_CODE_SECRET` to a cryptographically random value of at least 32 bytes; retain it across releases. Changing or losing this key makes existing letter mappings unreadable. Do not put it in source or static bindings.

Create `createWithdrawalBridgeHandler({namespace:env.WITHDRAWAL_CODES,allowedOrigins:[env.PLAYER_ORIGIN,env.AGENT_ORIGIN]})`. Call it before the existing routing; a `null` result means an unrelated route. Both existing Player and Agent Workers should forward these same-origin routes through their existing Provider service binding:

- `POST /api/agent-withdrawal-request` — unchanged `{amount,agent_id,key}`.
- `POST /api/agent-withdrawal-lookup` — unchanged `{player_id,code}`.
- `POST /api/agent-withdrawal-settle` — unchanged `{id,player_id,code,confirm_cash_paid:true}`.
- `POST /api/withdrawal-code-ticket` — authenticated Player recovery `{id,agent_id}`.
- `GET /api/history` — original history plus letter-code translation for registered new tickets only.

The allowed canonical origin is fixed to `https://zplay-rebuild-api-staging.up.railway.app`. Original cookies and Origin are forwarded; redirects are refused without forwarding credentials to another host. `/api/me` must return the direct profile `{id,role,public_id}` for a Player or `{id,role}` for an Agent. If status is present it must be active. The existing session API remains authoritative. Same-origin history GET can omit Origin when the request URL itself has an allowed origin.

The mapping uses one SQLite DO per actual Agent and Player public ID, a separate Player history registry, and an Agent-wide limiter. All critical state updates are synchronous SQLite transactions; RPC is used between the Worker and DOs. An intent and its unique code verifier are persisted **before** the original financial request. Codes are five uppercase letters, generated through a secret HMAC and random identity. Only an HMAC verifier and AES-GCM encrypted original numeric code persist. Neither raw numeric nor letter codes persist. A separate immutable local audit records dispatch/acceptance/settlement and code rotation.

After 20 minutes a letter code expires. An authenticated Player can reopen its ticket/history to rotate that code without another reservation. Original Agent lookup still checks actual hierarchy, status, limits and the original reservation on every new Agent access. Both lookup and Agent-wide attempts are limited in durable storage. Legacy numeric tickets retain their original routes.

## Ambiguous requests and actual contract limits

After a timeout or lost response the bridge **never automatically repeats a financial POST**. It recovers an issue only from original read-only history with an exact canonical ID or exact request key, Agent ID and amount. If those fields are unavailable, it returns `WITHDRAWAL_RECOVERY_REQUIRED_CHECK_HISTORY` and retains the intent for reconciliation. Accepted retries return the same ticket/code. Settlement recovery uses the original lookup; it never reposts an ambiguous cash payment. Original successful terminal status strings are preserved, rather than translating `paid`/`completed` into an invented status.

The deployed canonical server source was unavailable: it is an image service with compressed server variables, and Railway OAuth exposes names only. Dynamic Agent policy is visible in the current UI, so screenshot limits 500–30,000 ETB are **not** forced over actual policy. The bridge is protocol tested; no production withdrawal/debit/cash-payment was run by this work.

## Verification

Run `npm ci --ignore-scripts` in this directory if dependencies are absent, then:

- `npm test`: pure contracts, SQLite concurrency/recovery/security, both exact recovered UI bundles.
- `npm run test:runtime`: real Miniflare/workerd, actual SQLite-backed DOs/RPC/WebCrypto, 20 concurrent Confirm requests, 5 concurrent settlements, code encryption, identity isolation, full runtime shutdown/restart and original history translation. Canonical traffic is an isolated outbound fixture and never reaches production. Installed workerd supports compatibility date 2026-08-06; these tests use that date.
- `npm run test:postgres`: **unshipped direct-PG alternative** with a disposable local `csa_qa` fixture on 127.0.0.1:55432. It recreates its test schemas; do not run concurrently with the CSA PG suite. The existing server directory must have its pg dev dependency installed. Production is not contacted.

Evidence lives in `evidence/`. Exact UI tests read the recovered private bundles in `/workspace/recovery`; their contents are not committed here.

The other SQL/PG files (`store.mjs`, `canonical-ledger.mjs`, `handler.mjs`, `migration.sql`) are an independently tested **unshipped alternative**. They require the actual canonical policy/hierarchy/hold-wallet/transfer-kind adapter and are intentionally fail-closed without it. The Cloudflare deployment imports none of those financial SQL operations.
