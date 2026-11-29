# PopX dedicated shared-round client — source work, not a live release

The client in this folder implements two independent ticket panels attached to one server-owned PopX round. It does not generate outcomes, create a second wallet, enable the dormant account transport, or replace the existing release guard. A model version and SHA plus explicit same-origin endpoints must be supplied by the real host composition; the module supplies no default production path.

## What the current reference actually establishes

The saved current public references in `../next-queue-reference/` show a six-column, five-row candy board, two stake panels, a separate Auto cashout control on each panel, a past-round strip, and Players/Rounds/Top sections. The board advances without a bet. The rules say bets precede the shared round and a player may collect after a winning cascade. The screenshots do not establish private outcome probabilities or the exact cancellation/repeat-control behavior. The dedicated renderer must use current native artwork and server board changes; these images are evidence only.

The retained `independent74-demo-r17.mjs` contains a functioning, authored **single-player** cascade/crash model, `library74-v1:official72-popx-r3`, and explicitly reports `sharedSessionImplemented:false`. The existing zero-charge demo audit proves that implementation runs and rejects a second concurrent ticket. It cannot simply be labeled the two-panel shared-round implementation. That evaluator remains untouched.

## Existing account conventions retained

The client follows the existing M100 durable-before-POST transport and the SuperWilds replay-only recovery convention: two-decimal ETB strings, UUID request identities, immutable model pins, `X-Zplay-Library-Session`, `credentials: 'same-origin'`, `cache: 'no-store'`, `redirect: 'error'`, verified durable journal writes, and the original command on recovery.

Recovered exact backend sources are `game-expansion/continuation/backend-baseline/library-service.mjs` and `library-backend.mjs` from commit `9f13cc4b19735144804e002df658dff065551fd5` on the retained `work/zplay-remaining16-r4-20261109` branch. Their hashes match the retained Railway runtime pins. The exposed `/v2/library/state` and `/v2/library/action` service uses existing `shared.transaction(user, …)`, `shared.balance`, `shared.move`, and `shared.changed`; replay responses include `current_balance`. It is a per-user active-round service, not yet evidence of a multi-ticket shared PopX scheduler. Further exact shared-round composition recovery is owned by the queue agent.

## Required server boundary

`shared-round-contract.mjs` is the executable schema. Its protocol identifier is `zplay.popx.shared-rounds/v1`; the reserved dedicated game is `zplay72_popx_v1`. These are a proposed per-game adapter boundary, not a claim that the current backend exposes them.

| Field | Required authority and meaning |
| --- | --- |
| `model_version`, `model_sha256` | Exact installed operator model pins supplied by the host, never a guessed provider model. |
| `sessionId` | Current authenticated guard used by the existing Player host. |
| `account_scope` | Stable opaque 64-hex owner namespace across re-login. The backend derives the real owner from authentication and checks this value; the client value is never authorization. |
| `revision` | Monotonic owner-view snapshot revision covering every visible round/ticket/wallet change. Equal revisions must have identical facts; `server_now` alone may advance. |
| `wallet.revision`, `wallet.balance` | Existing authoritative ETB wallet state. An adapter must supply a real revision covering external game/account changes, not a client timestamp. |
| `round` | Server UUID, sequence, version, phase, five-by-six symbol board, multiplier in basis points, and next event time. The renderer never chooses symbols. |
| `bet_window` | Exact server-issued current/next round UUID, sequence, expected version and close time. The client may disable an expired window but cannot invent the next round. |
| `tickets` | At most one current ticket record per slot (1 and 2); server ticket UUID, original accepted request UUID, round identity, stake, auto-cashout, version, state, authoritative quote/payout, allowed actions. |
| `limits` | Current min/max/step stake and min/max auto-cashout, provided by the account policy. Free-demo preset values do not override ETB policy. |
| `capabilities` | Explicit `shared_rounds`, `ticket_slots:2`, `server_auto_cashout`, `idempotent_recovery`. A single-player fallback is refused. |
| `release_ready` | Gates new bets. Existing authorized cancel/cashout/recovery actions remain subject to the server's allowed actions. |

The client exposes `connect`, `refresh`, `setDraft`, `place(slot)`, `cancel(slot)`, `cashout(slot)`, `recover(slot)`, `snapshot`, `disconnect`, and `dispose`. A draft change or local timer sends no financial request. The dedicated `popx-autoplay.mjs` can place later tickets only after explicit per-panel START, and each placement still passes a fresh server read and the same durable command path. STOP, blur, hidden view or page-cache suspension disarms future placements. A local dispatch guard also cancels an unsent automatic placement while its fresh read or request digest is pending. An already dispatched uncertain request is preserved. Per-ticket auto cashout is distinct from autoplay: it belongs to the accepted immutable ticket and must execute server-side even if the tab closes.

### Commands and responses

Every command carries protocol/game/model pins, owner scope, request UUID, slot, round UUID/sequence, and action. `place` adds the server's expected round version, stake, and nullable auto-cashout basis points; it has **no client-created ticket ID**. `cancel`/`cashout` add the server-issued ticket ID and expected ticket version; they have no client payout or credit amount. Extra authority fields are rejected.

The client computes `request_digest` as SHA-256 over recursively key-sorted canonical JSON of the original command. The durable record stores that exact command and digest before POST. Recovery sends the same command plus `replayOnly:true` using the current authenticated guard for the same `account_scope`. The server must exclude that transport flag from the fingerprint and deduplicate before validating today's phase/version.

An acknowledgement binds the original request ID and digest, account/model/session, and validated current snapshot. It is one of:

- `accepted`: terminal, with the immutable ticket state at acceptance and existing-ledger receipt.
- `rejected`: terminal, with a correlated error code and no accepted ticket/receipt.
- `pending`: nonterminal, no receipt; preserve the request for recovery.

An accepted receipt's `entry_id` is the UUID of the existing canonical `sw_rebuild.transfers.id` used by `sharedWallet.move`; the existing double-entry ledger references that transfer. It also includes request/ticket/round IDs, wallet revision, currency, before/after balance, debit, and credit. The client verifies `before - debit + credit = after`. A place debits its exact stake; a queued cancellation refunds that stake; a cashout credits the ticket's authoritative payout. This defines the proposed adapter's queued-ticket reservation convention. If the recovered host uses a different reservation convention, adapt this explicit contract and tests to that host before mounting; do not quietly introduce a new ledger.

The acknowledgement's current snapshot may be newer than its historical receipt. A delayed accepted response still resolves its own pending journal but cannot overwrite a newer board, ticket, or balance. Terminal ticket facts cannot change on replay. Generic HTTP 400/409/503 or a timeout is not acceptance/nonacceptance proof and never clears an uncertain request. `GAME_RELEASE_NOT_READY` remains a blocking error.

### Server composition requirements before activation

The existing account transaction/ledger must atomically own each request and immutable receipt, serialize cancellation/cashout against automatic settlement, and enforce owner/round/slot uniqueness across tabs. A localStorage journal is recovery data, not a cross-tab lock. A replay-only miss must not create a ticket; it must be serialized against the original request so a terminal rejection cannot be followed by a late original acceptance. Account re-login must preserve access to the same immutable accepted request while preventing another account from replaying it.

The initial native composition enforces one accepted ticket per owner/round/slot, including cancelled or settled records. Both server and client refuse another place in that same window. A later round window re-enables the terminal slot. Replacement semantics cannot be assumed from the old single-player engine.

Current native public visual configuration establishes **nine ordinary symbols and one multiplier-coin role with two value-dependent skins**. Coin values must be explicit in optional `round.coin_values` (five-by-six nullable basis-point integers); the renderer never invents them. Optional `round.transition` carries `kind:'cascade'`, `from_version`, `to_version`, and the retained evaluator-shaped `removedPositions` / `survivorMoves`. Before animation, the dedicated presentation verifies every surviving source/destination, symbol identity and column order against the accepted before/after boards. The eleven-ordinary-group retained model is not silently mapped onto special coin art.

The missing shared-round authority must retain the existing approved evaluator as a preserved implementation while supplying a separate native-compatible model and publishing server-created shared round/ticket identities, deterministic accepted transitions, cancellation windows, auto-cashout decisions, and final settlements through the existing wallet. The recovered eleven-ordinary-symbol evaluator cannot supply the new coin role by a cosmetic permutation. The separate composition is documented in [server/SERVER_CONTRACT.md](server/SERVER_CONTRACT.md); it defaults to closed admission and requires the actual native authority and existing host dependencies. This folder does not claim those backend services are already installed.

## Verification performed

Run only the focused client suite:

```sh
node --test codex-work/resume72-20261129/popx/shared-round.test.mjs
```

It currently passes 33 checks: independent panel concurrency, repeated-tap suppression, pre-POST persistence, refusal and uncertainty recovery, stale response protection, session/account isolation, immutable replay after re-login, queued cancel only when permitted, active cashout, per-ticket auto-cashout intent, current server limits/release gate, money/identity tamper refusal, bounded same-origin HTTP, explicit autoplay START, STOP during a pending state read, pause and authoritative balance stops. All transport fixtures use injected functions or `https://popx-fixture.invalid`; there are zero production financial calls.

The separate presentation suite passes twelve focused checks:

```sh
node --test codex-work/resume72-20261129/popx/popx-presentation.test.mjs
```

It covers the exact nine ordinary/two coin-skin native mapping, trimmed/rotated atlas coordinates, phone/wide fit, observed Bet Accepted versus allowed cancel/cashout, complete gravity moves with unchanged coin values, native coin rendering, image-decode readiness/hash rejection, suspended audio and the `.invalid` page boundary. These results establish source behavior, not live gameplay, visual parity, installed model approval, or DONE.
