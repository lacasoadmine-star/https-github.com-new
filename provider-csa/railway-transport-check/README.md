# Railway transport comparison

One-shot diagnostic in the existing Superwin Railway project. No public domain,
database credentials, Player record, wallet mutation, valid game request, or
production routing change. Existing API credentials are referenced privately
from the original wallet service. Runtime exits after one account GET and one
POST with an empty JSON object; the latter cannot name a Player or game.

Both calls use the unchanged provider API path and HMAC contract. Logs contain
only operation, status, elapsed time, fixed content category and an allowlisted
error code. Response text, account details and credentials are discarded.
Configure restart policy NEVER so this is not a recurring probe.

This does not verify game rendering. A JSON validation rejection from Railway
would justify further investigation of Cloudflare transport; the same HTTP502
would disprove that changing egress alone resolves the reported failure.
