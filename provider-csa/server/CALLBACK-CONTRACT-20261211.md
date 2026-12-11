# Provider wallet callbacks — 11 December 2026

Scope: backend only. Keep provider financial calculations, immutable journal,
canonical ETB wallet, HMAC/raw payload validation, existing Player grants,
legacy provider identities and all portal assets unchanged. No protocol text or
example figures are added to a Player or Agent screen.

`POST /api/csa/wallet` retains the existing provider contract: HTTP 200 JSON,
integer minor units (2000 = 20.00 ETB), `OK` plus current balance, and
`INSUFFICIENT_FUNDS` plus actual balance. The original journal makes accepted
transactions idempotent. An independent signed credit requires no preceding bet;
unknown/blocked accounts, invalid signatures and conflicting transaction reuse
remain real errors. Existing refused insufficient-funds receipts remain refused
on retry; they must never be relabelled as a successful debit.

The callback admission queue formerly refused waiting requests after 2250 ms or
32 pending movements for one Player. The new callback-only queue serializes each
canonical Player, fairly shares sixteen movement connections among Players, and
does not turn waiting capacity into `ERROR`. Read callbacks have their own
sixteen connections. Original transaction locks are retained: only the required
Player/house wallet rows are locked, never the whole wallet table. The existing
savepoint/skip-locked admission releases partial row sets while waiting, so one
blocked Player cannot hold the house row and stop other Players. Original Play
admission and already-ended grant handling remain unchanged. No automatic money
retry is introduced; accepted duplicate delivery still uses the durable journal.
Independently verified in-flight retries can share work across a changed delivery
timestamp or JSON key order; all other fields and non-delivery headers remain in
their identity. Forward the exact original raw body to the financial handler.
The callback's pre-money admission budget is 6500 ms rather than 5000 ms, leaving
room for commit/response before the provider deadline while avoiding an early
refusal of an otherwise-ready request.

After a long admission wait, lock acquisition always makes one nonblocking
attempt. An expired waiting budget alone can no longer reject an otherwise-free
wallet. A genuinely busy row still releases the partial lock set and respects
the existing lock budget. No transfer, journal or uncertain commit is retried.
An actual HTTP/PostgreSQL regression waits 6700 ms in admission, then obtains
the free original rows, returns OK in 6742 ms and posts one balanced transfer.

Validation: 86 PostgreSQL/HTTP/financial checks and 9 isolated backend checks passed; TypeScript and wallet
build passed; all three frontend builds passed. Generated public wallet build
outputs were restored to the deployed baseline, because production retains its
original private runtime and exact hash guard. The runtime changes are confined
to `node-host.mjs`, its new callback queue, the existing admission wrapper,
the nonblocking lock probe and the Docker copy of the new module. No financial
SQL or private runtime is changed.

The isolated mixed-load test used 1000 synthetic Players and 5000 real HTTP
callbacks. All responses were HTTP 200, p99 5942 ms, maximum 6210 ms; the complete
multi-stage arrival batch took 11622 ms. All 2000 unique nonzero movements
posted once; every transfer had two balanced ledger legs. With 160 movements
waiting for one locked Player, an unrelated Player completed in 159 ms. Queue
capacity refusals and ledger imbalance were zero. Evidence:
`evidence/callback-contract-20261211.json`.

This is isolated component evidence using the existing public financial source,
not an all-games or private-production load certification. Storage outages,
extreme overload, locks held by external transactions and invalid Player/grant
state can still cause genuine failures. Waiting is not a guarantee of arbitrary
throughput or an unconditional eight-second response. Never return a fabricated
`OK` or balance to conceal an uncommitted movement.

Publication starts from deployed wallet commit
`3cca8a8e90c91effa560f4968c7a87b8cc9cce6b`. Preserve its exact inline private
loader, source/QA variables, database, overlap/drain configuration and the
unrelated staged Railway patch. The Player, Agent and Provider Workers require
no deployment for this change. Live rollout and read-only health/log evidence
are recorded separately after activation; no production test money is created.
