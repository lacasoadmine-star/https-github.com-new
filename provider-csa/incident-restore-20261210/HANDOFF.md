# Published payment and access restoration — 10 December 2026

The user's latest direction withdraws the payment-scope update and requires the previously working Owner/Agent access, deposits, withdrawals and Player Play route to remain. This incident record supersedes the withdrawn `payment-scope-20261210` release. Its three commits remain in Git history for audit; their runtime and UI changes have been reverted. Existing core Owner tools remain. Do not re-enable the withdrawn terms gate, two-Agent gate, new address restrictions or 90% withdrawal eligibility policy.

## Actual live state

- Provider136 `b14f859e-d65c-477e-91f5-91333e05eb41` is restored at100% through `c96b4618-ac72-4274-ad81-61c99e518969`. It removes the newly added Deposit terms surface and payment bridge; all original game modules and the native Player dashboard remain.
- Agent104 `43e3d64a-1f22-430a-84ad-208cb8ca06a1` is restored at100% through `badcc71e-142e-483b-a671-22444b7f5b3c`. The previous Owner tools and original scoped Agent workspace remain.
- Wallet `d7ae6f56-8802-48ed-b005-0978de8a5e7e` is SUCCESS at the previously verified source `d4b3b3cc223800268a114a53532c68f049596108`. Its private financial source is again the exact original52 hash. The original loader and QA9 remain. The added payment-scope financial loader is removed.
- Native `6f13160d-d4ec-4961-bfae-2eaa928a6123` is SUCCESS at the previously verified source `9c0c852be95f076cf584245ce48c2d19175c04f9`. Its saved original start command is byte-identical. All original inline guards and startup QA remain enabled. The withdrawn Native deployment has drained and is REMOVED.
- Player510, canonical3, PostgreSQL deployment `ba730935-e0ec-433f-ac42-47c695799266`, volumes, existing accounts, role values, passwords, balances, ledger and in-flight withdrawal records were not replaced or reset. The unrelated staged Railway deletion `c6a932e7-c076-43ca-9ebe-8b01d0d14f11` remains unapplied.

## Policy removal without financial rewrites

At `2026-12-10T01:24:21.482Z` (04:24:21 Addis Ababa), Wallet startup logged `payment_rule_suspended`, with the existing `agent-channel-90-v1` setting changing from `active:true` to `active:false` and `financialWrites:0`. This disables the added eligibility checks for everyone, including people with existing payment-scope rows. Financial/history rows and the sidecar audit data remain preserved. No permission values, wallets or withdrawal records were reset to achieve this.

The production start command retains the original private loader/QA9 and adds one data-URI import of `suspend-policy.mjs` before `node-host.mjs`. Its SHA256 is `8922972e31fa2b54057ed676a19b91450bcbdbd0a2162ef80f43aa6c08bb0685`. It only updates the version-checked eligibility setting, in one bounded transaction, using the existing private database connection. It is idempotent and refuses an unexpected policy version. It does not access canonical wallet or ledger tables. Keep this suspension in place; do not restore the withdrawn activation endpoint or the new Loader54.

Two temporary Function attempts and one empty recovery service could not acquire a runnable Railway instance. They executed no database work and have been deleted, with no detached volumes. The actual suspension ran through the existing Wallet's rolling deployment. The task's temporary registered SSH key was revoked and its four local files removed. No PostgreSQL restart, new production account, synthetic credit, wager, cash payment or external message was performed.

## Verification

The original Native isolated startup QA passed live: one commit for twelve cash-payout retries, deposit and rollback scope checks, enforced EPOS address snapshot, conserved wallets and zero provider ledger net. These are original isolated fixtures, not transactions against real customers.

After the source rollback,65 actual PostgreSQL/HTTP money regressions and25 Owner/Agent scope checks passed locally. They cover debit/credit/refund idempotency, concurrent withdrawals and bets, Agent/Owner separation, existing payment configuration and original password derivation. The separate suspension fixture proves active-to-inactive, safe repeated execution, unchanged wallet/ledger sentinels and refusal on a foreign version. Six live guest browser checks at320/390/1280 show one root, no overflow, undefined text, page error or open dialog; the added payment terms script is absent. The existing staff Welcome Back Login remains.160 read-only Wallet/Native health probes returned200; these began after the Wallet policy transition and cover the Native rollout, not every active financial callback.

Backend and all three frontend build checks are recorded with the final source verification. Original green CI for the restored live sources was48433747248 (Wallet) and48431163261 (Native/Agent). A rollback-record commit does not redeploy them: retain explicit source pins.

## Remaining provider incident

The newest recording shows SmartSoft Jungle Sisters opening and spinning with ETB, then KA Gaming Alexander the Great (`45916`) failing. Five exact organic launch events returned `PROVIDER_GATEWAY_UNAVAILABLE`: official `POST /v1/sessions` answeredHTTP502 with16 bytes of text classified as a gateway response. The same upstream failure is also recorded before this update on Provider136 for game45318. This is separate from the withdrawn deposit rules. The documented signed request, enabled/mobile game metadata and ETB identity path were reviewed; no unsupported alternative endpoint was invented.

The official provider's gateway has not been repaired by this rollback. Do not claim that every paid title or20000 simultaneous paid Players now work. Do not hide the failure with fake success, demo games, altered winnings, forced4% quotas, invented game URLs, impersonated sessions or automatic replay of an uncertain session/money POST. The saved event evidence excludes player identity, contacts, tokens, raw provider body and credentials.
