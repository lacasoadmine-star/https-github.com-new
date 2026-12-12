# Nonblocking single-wallet balance snapshot

The first wallet correction (`39b7e2f`, Railway `f0706371`) removed an optional
browser-grant lock. Subsequent real traffic still reported `55P03` and expired
browser grants. Do not describe that deployment's monetary traffic as error-free
because its 136 health probes succeeded.

PostgreSQL's 11 December 23:54:19 UTC log identifies another exact statement:

```sql
SELECT balance FROM sw_rebuild.wallets WHERE id=$1 FOR SHARE
```

That single-wallet read is used by the retained private handler. The existing
snapshot adapter recognized only the two-wallet `FOR UPDATE` statement, so a
verified read-only balance callback could still wait on a concurrent movement
and fail with `55P03`. A real disposable PostgreSQL regression reproduces the
timeout through the original authenticated balance reader.

The adapter now removes `FOR SHARE` only from that exact single-wallet read,
and only inside an independently signature-verified balance callback. It reads
the previous committed amount during an unfinished movement and the new amount
after commit, without caching or exposing uncommitted funds. Player/account and
session authorization locks stay intact. A debit cannot borrow this exception;
the regression explicitly proves its existing lock is retained. All transaction,
ledger, reserve, idempotency and provider settlement rules remain unchanged.
Prepared query objects keep their values/options and lose their name when the
SQL is changed, avoiding a conflicting named prepared statement.

The deployment must retain the original private52 source, startup QA, complete
inline loader, Docker/runtime configuration, overlap/drain and database. It
extends the already-published `39b7e2f` correction and does not replace it. The
Provider162 login continuation (`e637b64c-1fbb-4bbc-888a-d375f3d496c9`) remains
live and independent. Do not reconnect the Provider or native backend to this
wallet branch.

Additional database maintenance on the existing PostgreSQL service:

- Enabled the offered platform-managed `pg_stat_statements` 1.12 extension,
  without a restart or statistics reset, to inspect normalized statement costs.
- Created `csa_ledger_created_at_brin_20261212` concurrently on
  `sw_csa.ledger_entries(created_at)`. It is a valid 32 KiB BRIN index for the
  append-only ledger's global date-range reads. The existing cashback job was
  scanning the ledger by date without a matching leading-column index. Keep
  historical data and all older indexes. Do not claim a measured latency gain
  without actual plan/usage evidence.

The ten historical deadlocks remain cumulative statistics, not new events or
records to erase. New admission/lock failures, genuine ended/expired grants and
all-games paid capacity must still be reported honestly after publication.
