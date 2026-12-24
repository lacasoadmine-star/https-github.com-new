# Player and game continuity — 24 December 2026

The running wallet source was observed at `d40b39046a211c17d0e321de4921108f14f0e033`.
An otherwise valid 24-hour login received a separate rolling 60-minute Play grant.
Accepted launch/open requests could also expire in admission after 4,500 ms;
heartbeat/end requests used 1,800 ms.

Active ETB grants now follow their own original canonical login expiry. The
recognized rolling-hour trigger function upgrades in place without session-table
DDL or a bulk rewrite. Existing valid grants adopt the expiry on their next
authorized update. Ended, expired, foreign, suspended and revoked grants retain
their original checks. A genuinely expired game must be reopened normally.

Both Play admission lanes now use the explicit `maxWaitMs: 0` option. Accepted
requests keep their place until their turn. Connection counts, pending capacity,
per-player fairness, original financial queues and authorization remain in place.
Each original operation still runs once. The provider owns its issued tokens and
can impose its own session and network limits; no unlimited upstream lifetime or
latency is claimed.

Local validation:

- 26 PostgreSQL/queue/upgrade checks, including a simulated 61-minute interval,
  independent games, two players, blocked/revoked login and an exclusive
  session-table lock during the function-only upgrade.
- 60 wallet/HTTP/identity regressions, including delayed credits and duplicate
  delivery, 1,000 fixture players and 5,000 HTTP callbacks with balanced ledgers.
- Nine backend tests and all three portal builds.

The two new regressions failed against the observed source and pass with the
fix. The preservation workflow runs the new continuity tests. All fixture
accounts and movements are restricted to disposable loopback PostgreSQL.

Deployment scope is the existing `superwin-csa-wallet-runtime` service only.
Its original start command, private module configuration, source settings and
networking are retained. Do not apply the unrelated staged deletion
`c6a932e7-c076-43ca-9ebe-8b01d0d14f11`. Read the terminal deployment result,
canonical-login installer event and live health before claiming publication.
