# Native Player registration continuation

The retained renderer performs POST /api/register, then POST /api/login, then confirms /api/me. A successful account-creation receipt need not issue a session. The older portal boundary required one at registration, converting a successful 201 into PLAYER_LOGIN_REQUIRED and preventing the next native login. Repeated sign-up attempts then encountered the original duplicate-account and rate-limit responses.

Allow only an original Player 201 creation receipt with no authentication cookie to continue unchanged. This does not authenticate the caller. Login still requires the original server-issued session, signed companion cookie and confirmed Player role. Original registration payload, validation, phone uniqueness, passwords, age/terms, duplicate errors and rate limiting remain authoritative. Do not automatically repeat a failed registration or clear rate limits.

Deploy the small registration entry over the original PLAYER service binding. Change only the four already-existing /api/register routes on the four Player hosts. Original login/me/logout routes, SEO, Agent, canonical router, Provider, games, backend and ledger stay intact. This separate narrow entry avoids reading or replacing existing production Worker packages. No production account is created for QA.

Regression tests execute the retained native renderer's actual create-then-login continuation with an isolated account store. Backend tests use disposable SQLite and all three frontend builds must pass. Route baseline, exact versions and verification are recorded alongside this file. Restore the four old route script assignments for rollback; no data migration is involved.
