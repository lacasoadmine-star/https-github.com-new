# Player continuity after Back and beyond one hour

Continue the deployed Wallet `a3448c2606efabb4d824d99e07de026051ae3637`
and Provider163 `65e71cd6-c053-419a-9552-8c038c467432`.
The existing provider launch already sends the durable account-scoped
`account_player_id`, independently of the per-game internal grant or browser
login token. Keep that identity and the activated per-game index unchanged.

The remaining internal idle limit was the active-Play trigger. It set each
grant to `min(native_login_expiry, now + 60 minutes)`, although the native
Player login is persistent. A suspended tab or a Back navigation that stops
heartbeats could therefore leave a valid login with an expired game grant.

Active grants now use the existing authorized native login's expiry. The
original heartbeat returns that stored expiry, and the compatibility renewal
path follows the same policy. Pending one-use launches, expired or ended
grants, logout, blocked users, currency, origin and account checks retain their
original authorization. Provider-issued game URLs/tokens retain their own
provider-controlled lifetime. This does not promise that an old studio token
will remain valid indefinitely, or replace the studio's session protocol.

The online install recognizes the exact deployed previous trigger body and
replaces only its function. It performs no session-table DDL, bulk grant
rewrite, or wallet/ledger write. Already-running authorized games pick up the
policy at their next original heartbeat. A disposable PostgreSQL test holds
the game rows locked throughout this upgrade and verifies it completes, then
checks that heartbeat changes only the existing grant's expiry.

Validation before publication includes real PostgreSQL lease/install and
provider-scope checks, the current delivered Worker/client Back/receipt
tests, and canonical financial regressions. Production account creation,
synthetic credits, paid spins and customer-session impersonation are excluded.
Publish only this compatible Wallet source, preserving Provider163 and every
existing platform setting. Record the exact final deployment and observed
live behavior in publication.json after terminal SUCCESS.
