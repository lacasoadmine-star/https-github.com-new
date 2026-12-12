# Explain the remaining actual Play-session rejections

This follow-up continues the deployed stable Player and independent-game release (PR73). It preserves Provider163 and Wallet's per-game index/bootstrap guards, original login, actual60-minute renewal, canonical ETB balances and signed debit/credit/rollback.

Read-only Railway evidence identifies the initial two `PLAY_SESSION_EXPIRED` records as HTTP410 from `/api/csa/play-session`, rather than signed wallet callbacks. Independent Cloudflare metadata identifies heartbeat requests. Their historical records contain no grant-state or expiry cause, so those exact old causes cannot be recovered from the generic code. A bounded later window returned163 successful Play-session responses and no errors; further observation then found three more refusals. Do not describe the shorter clean window as permanent recovery.

The pinned private runtime has two Play-session410 guard sites: the authenticated grant lookup did not match exactly one row, or the grant is expired/in the wrong transition state. Missing/expired native authentication is a separate401. Explicit end retains its existing idempotent behavior. Network failures and503 responses already preserve the game frame and retry only the authenticated heartbeat; uncertain provider POSTs and money operations are never replayed.

The narrow change adds fixed cause/action categories at those same two existing guards, with bounded logging, no extra SQL and no personal identity/token/payload/balance output. Every original refusal, HTTP status, authorization condition, monetary query and transaction remains authoritative. Genuine ended/expired/foreign grants must not be revived to hide the code.

Focused tests check the exact guards, response preservation, privacy and log bounds. Recovered full-private native/wallet verification uses a disposable local database with external network blocked. Production evidence is limited to read-only service observations and normal organic traffic; no account impersonation or synthetic production financial records.
