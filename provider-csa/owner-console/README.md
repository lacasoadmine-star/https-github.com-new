# Superwin Owner operations

Open System Management and expand **Game limits, reserve, cashback & Telegram**. Only active Owners can read or change these controls. The server checks the active session on every request. The account directory uses the existing downline, permission, profile, credit and commission workflows.

## Financial records

A verified player credit has one immutable self-deposit transfer. Both Owner reports display its ID, public player ID, time, amount and Auto-Credited status. Accounting filters retain the completed state. Pending verification and a failed provider check have no posted credit. An SMS reference must identify a unique transaction. Neither the receiving phone nor its shortened reference is proof of payment.

Add Reserve moves available ETB from the signed-in Owner wallet into the house wallet in a single transaction. The transfer ID, ledger entries and audit record use the same idempotency key. A Telegram post goes only to the selected configured destination. The server durably records the claim before sending. If delivery is unknown, check the target before creating a new post.

## Limits and cashback

Limits start disabled. When enabled, the monitor compares recorded payouts with stakes by game for the current hour and day in GMT+3. It samples every 30 seconds. A reached threshold pauses new launches for that game. Zero pauses all new launches. The monitor leaves active play, provider outcomes and settlement callbacks unchanged. A stale snapshot expires after at most 90 seconds.

The existing settlement service owns awards. The Owner report calculates an independent estimate for the last completed Ethiopian day using confirmed, non-void rounds and completed reconciliation jobs. It excludes wins and withdrawals and compares five percent of remaining loss with posted credits. A discrepancy needs investigation in the settlement service. This report cannot issue or reverse a payment.

## Release and checks

The wallet was deployed from e36dd36 on Railway. Deployment 47d11085-a4ab-432b-859f-abbd19556172 passed health checks. The read-only startup check reported operations ready, verifier configured and a 500 basis point cashback policy. This check does not authenticate a real receipt or prove that a cashback transfer was posted.

For the Agent presentation, preserve the four modules and AGENT_ORIGIN service binding from Cloudflare version c788ef55-df6b-4407-99b4-873d01818a7f. Upload this directory's worker.mjs as **operations.mjs** and use it as the main module, leaving the original worker.mjs in place. The active version is 525c9aea-67c0-4827-b9a5-d12108942341. This extension leaves other routes with the original handler.

Run python browser.py for a browser-local Owner fixture against the deployed JavaScript. The test intercepts all writes. No credentials or actual Telegram destinations are needed. The test data is synthetic.
