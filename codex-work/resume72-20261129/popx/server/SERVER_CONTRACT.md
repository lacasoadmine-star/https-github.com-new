# PopX ticket and settlement composition

This is an **unmounted source implementation**. It has no production route defaults, deployed schema, installed round authority, provider probabilities, browser-supplied outcomes, or enabled account gate. The existing single-player `library74-v1:official72-popx-r3` evaluator remains unchanged and is explicitly refused as this native shared-round authority.

## Implemented boundary

`PopXService` uses the executable wire schema in `../shared-round-contract.mjs` and the normal client actions `place`, `cancel`, and `cashout`. A trusted host supplies `{userId, account_scope, sessionId}` after authenticating the existing Player. The command's owner scope is a consistency check, never permission to select an account.

The service provides:

- `state(actor)`: current native round, two ticket slots, policy limits, current canonical wallet and monotonic owner-view revision. It also reconciles that player's previously accepted tickets against the native authority.
- `action(actor, command)`: serialized placement, queued cancellation, or native-quoted cashout; an immutable correlated acknowledgement is stored atomically with the existing ledger movements.
- `settleUser(userId)`: server-side recovery for previously accepted obligations, including accounts that subsequently became blocked. It never admits a new bet.
- `reconcile(limit)`: at most 100 owners per call, each in its own canonical account transaction. A failing owner is reported and cannot abort the other owners in that batch.
- `createPopXReconciler(service, options)`: an explicit host-owned timer, with one in-flight reconciliation. Importing the module does not start it.

There is at most one accepted ticket for each owner, round UUID and slot, and at most two unsettled slots for an owner. Cancellation consumes that round/slot identity. A later authoritative round opens the slot again. The current reference does not establish replacement/repeat behavior, so no replacement ticket is silently manufactured.

The current official DEMO observation reported by this task's browser QA saw both accepted positions display disabled **Bet Accepted**, with no cancellation action in that observed interval. A winning cascade alone did not open the collect control; the native cashout window opened separately. Accordingly, this implementation makes **no unconditional native cancellation assumption**. A queued refund is available only if the injected authority explicitly permits cancellation, and a positive native quote does not itself permit cashout. Window changes must advance the authority version even when the board artwork is unchanged.

## Exact canonical wallet integration

`CanonicalPopXWallet` calls the recovered interfaces directly:

```js
sharedWallet.transaction(userId, callback, { requireActive });
sharedWallet.balance(tx, walletId);                    // BigInt minor units
sharedWallet.move(tx, from, to, amount, transferId,
                  actorId, kind, notes);
sharedWallet.changed(tx, userId, event, targetId, details);
```

The exact recovered `native-family-preserved.mjs` implementation takes the existing `native-family:<user>` advisory account lock, verifies the Player role and account status, uses immutable `sw_rebuild.transfers` identities, and writes paired `sw_rebuild.ledger` entries. Its `changed` method records `sw_rebuild.audit` and advances `sw_rebuild.live_revisions` for the account and its existing parent chain. Source provenance and the fourteen exact recovered module pins are recorded in `backend-source-provenance.json`.

The adapter reads `sw_rebuild.live_revisions` for the wallet revision, with a locked canonical wallet row ensuring a consistent balance/revision read. A changed balance with an unchanged revision, or a regressing revision, is rejected. The host must verify that **all** existing account mutation paths advance this revision before admitting PopX bets; this source does not declare that system-wide check complete.

Each ticket's reserve is a row in the **existing canonical `sw_rebuild.wallets` table**, following the recovered LibraryService reservation pattern. It is not another player balance or ledger. Placement debits the player's stake to the house and moves the native model's maximum gross liability from the house to that reserve. Cancellation refunds the stake from that reserve. Cashout pays only the native authority's quote; unused reserves return to the house. A loss releases the reserve and creates no additional player debit. The aggregate potential payout check includes both outstanding ticket liabilities and the existing `account_limits.max_balance` policy.

`wallet_receipt.entry_id` is the UUID supplied as the canonical **transfer ID** to `sharedWallet.move`; canonical ledger rows reference that transfer. A receipt records before/after balance, debit, credit and the resulting existing account revision. There is no fabricated ledger row ID. Terminal auto-settlement audit events retain the native event ID and transfer ID; they do not rewrite the original placement receipt.

## Transaction and replay invariants

The transaction order is:

1. Existing canonical player advisory lock and Player/account checks.
2. Native authority locks its own required round rows in a stable order.
3. Owned active ticket rows, ordered by round sequence and slot.
4. All existing affected canonical wallet rows, sorted by wallet ID.
5. New ticket/reserve, canonical movements/events, immutable request response and owner view within that same transaction.

New reserve IDs are private to that transaction. Neither the authority lease nor this composition may acquire another player's account lock or settle another player while retaining these locks. The injected round authority must retain its relevant round locks until this canonical transaction finishes. PostgreSQL and cross-service lock behavior still need integration verification against the retained host; the in-memory harness is not a deployed database test.

The SHA-256 request fingerprint uses recursively sorted canonical JSON. Only the transport flag `replayOnly:true` is removed. The first committed result owns the account/request UUID forever; a changed intent using that UUID is refused.

An existing receipt is looked up before current phase/version validation. Replaying an old accepted request does not ask the authority to reopen its historical betting window. Its historical receipt is returned with a newly verified current snapshot and current session guard.

A replay-only miss is serialized on the same account lock as the original and records a terminal `POPX_REQUEST_NOT_ACCEPTED` tombstone. A delayed original cannot revive that UUID. If an internal failure prevents the transaction from committing, the request remains uncertain; it is not reported as rejected. In particular, exceptions after a money move or during receipt persistence roll back all ticket, wallet, ledger and request changes. Business-rejection handling is deliberately outside the money-movement code.

The service checks the fresh server clock again after a delayed placement preflight and before its debit. An expired betting window cannot be backdated by a slow authority response. The actual native authority must implement the corresponding phase/round lock semantics and its own authoritative timing.

## Required injected native authority

The constructor does not supply an authority. With none, it throws `GAME_RELEASE_NOT_READY` and performs no new wallet action. An authority descriptor must match the exact host-installed `model_version` and `model_sha256` and declare:

```js
{
  game_id: 'zplay72_popx_v1',
  model_version, model_sha256,
  presentation: 'popx-native-9-plus-multiplier-coin/v1',
  implementation,                 // cannot be the retained single-player fallback
  shared_rounds: true,
  ticket_slots: 2,
  server_auto_cashout: true,
  recoverable_auto_cashout: true,
  idempotent_recovery: true,
  rows: 5, columns: 6,
  symbols: {
    ordinary: [
      'popx_blueberry', 'popx_raspberry', 'popx_orange',
      'popx_kiwi', 'popx_heart', 'popx_cylinder',
      'popx_cube', 'popx_star', 'popx_flower'
    ],
    multiplier_coin: 'popx_multiplier_coin'
  }
}
```

These are presentation and protocol capabilities, not private provider odds. No symbol weights, coin frequency, RNG, cascade multiplier formula, or payout distribution is inferred here. The host must verify installed native source/model hashes before supplying this trusted server object; a descriptor alone is not evidence of a real approved model.

`authority.lock(tx, {now, roundIds, userId})` receives sorted round UUIDs and returns a transaction-scoped lease:

| Member | Required behavior |
| --- | --- |
| `ready` | Native authority availability; false still permits recovery of accepted obligations if assessments remain available. |
| `view` | Current authoritative `round`, `bet_window`, and account-appropriate `limits` in the existing client schema. Board symbol IDs must be the exact nine ordinary roles plus the coin role. Each coin cell requires an explicit positive basis-point value; all ordinary cells' coin values are null. |
| `place(input)` | Server-created placement quote for the exact round/sequence/version, slot, integer stake and auto-cashout intent. Returns `round_id`, `round_sequence`, `authority_version`, `status:'queued'`, `liability_minor`, `expires_at`, and explicit `cancel_allowed`. It does not accept a client ticket ID, board, probability, outcome or payout. |
| `assess(ticket)` | Deterministic current transition for an accepted ticket, including replayable missed-frame auto-cashout or final loss. Returns model/round identity, nonregressing authority version, stable event ID, status, cashout/payout minor units, permitted actions and reason. It must use retained accepted model versions. |
| `collect(ticket)` | The exact permitted manual cashout under the same locked native quote, returning `cashed_out` and `manual_cashout`; payout must equal the current authoritative quote and remain within the reserved liability. |

An assessment's common fields are `round_id`, `round_sequence`, `model_version`, `model_sha256`, `authority_version`, `event_id`, `status`, `cashout_minor`, `payout_minor`, `cancel_allowed`, `cashout_allowed`, and `reason`. Nonterminal states have null payout. Automatic cashout requires an accepted non-null auto target and `reason:'auto_cashout'`. A final loss requires zero payout and `reason:'round_lost'`. The service never calculates a winning result from a client board or a UI animation.

The authority must own round creation, shared progression while no one bets, deterministic approved math, historical event retention, crash/coin outcomes, cancellation deadlines, and automatic cashout across missed updates and process restarts. **Those native capabilities are not implemented by the fixture or by this composition.** The retained old eleven-symbol single-player evaluator is not adapted or relabeled.

## Existing host admission and authentication

New bets require an injected existing-host admission adapter with all of:

- `cross_game_guards_installed:true`: the existing native/library/JetX start paths and PopX admission have verified reciprocal active-round protection. This file does not install or weaken those existing guards.
- `wallet_revision_covers_all_changes:true`: the existing revision invariant has been verified across account mutations.
- `canPlace(tx, userId, model)`: the actual protected account/model policy returns true.
- `assertNoForeignActive(tx, userId)`: returns true only when the existing shared-account guard admits a new PopX ticket.

No admission adapter is supplied by default. Neither new flags nor authority fields can be injected through a browser command. Closing new-bet admission does not rewrite earlier receipts or refuse otherwise authorized cancellation/cashout of accepted obligations.

`createRetainedPopXAuthenticator` reuses injected `verifyNative`, `resolveSessionUser`, stable server-derived account scope and the current existing session guard. `@system` cannot use the financial HTTP actions. `createPopXHttpHandler` requires explicit state/action paths, the existing bounded `readNativeBody` and retained previous handler. There is no default production endpoint or import into the current gateway. The host must retain immutable model compositions for accepted request recovery during upgrades; that version-routing integration is still absent.

## Verification and remaining integration

Run the focused suite without any external service:

```sh
node --test codex-work/resume72-20261129/popx/server/service.test.mjs \
  codex-work/resume72-20261129/popx/server/http.test.mjs
```

The 43 focused checks cover two slots and shared identity across players, concurrent duplicate/new request races, replay-only tombstones, exact ETB boundaries, aggregate liability and bankroll limits, rollback after debit/receipt failure, authority-permitted cancellation/refund, disabled accepted-ticket and cashout-window controls, manual/native-auto settlement races, blocked-account obligation recovery, receipt preservation, external balance revisions, native-role refusal, signed authentication, session isolation, route preservation, delayed close-time refusal and explicit scheduler lifecycle.

`fixture.mjs` is a synthetic, scripted authority and in-memory transactional database. It has no network calls or provider randomness. Its test-only balances and admission settings never touch an existing account. The tests exercise `CanonicalPopXWallet` against the recovered method contract and model rollback/conservation, but do not prove deployed PostgreSQL behavior, live model approval, native math, or live PLAY readiness.

Still required before any activation: the actual installed nine-ordinary-plus-coin shared-round authority; complete retained backend composition/model routing; existing signed Player/session integration; reciprocal guards and revision verification; separately reviewed additive schema installation; native scheduler/recovery attachment; and current live/reference acceptance. `schema.sql` is source only and has not been executed. No backend, gateway, account gate, repository ref or deployment was mutated for this task.
