# Original catalogue and targeted Play repairs

The latest owner instruction authorizes repairs supported by evidence: restore the original 11,913-game catalogue, make Play requests and responses use the correct game and existing ETB integration, and correct the confirmed mobile obstruction. This isolated candidate starts from the previously published v148 package, whose original foundation is commit `eba94de3cdd57527eabd8f0b731b56448fe3a6d6`, Cloudflare provider v146 `72108574-60ee-4351-922a-f2bd14cee385`. A deployment's age alone is not the acceptance criterion.

The sole runtime change from that v148 package is the Full catalogue link's top scroll clearance. The provider iframe's separate rendering failure remains under investigation; this candidate does not establish successful upstream gameplay.

## Changes

- A pending browser Play request belongs to its exact game path. Repeated taps for that game share it; a different game cannot receive the first game's launch result or submit a competing grant.
- Explicit Exit makes the provider iframe inert and removes it before returning to Games. The original authenticated, grant-specific end request uses keepalive, as browser Back already did.
- The server rejects an explicitly returned mismatched game ID before publishing a URL, redirect or receipt cookie. Omitted legacy response echoes remain supported. The existing currency, real-mode, Player, origin and grant checks remain authoritative.
- Safe correlation joins the selected game, accepted provider response, original Play actions and balance callback result. It records fixed result categories and one-way correlation values. It never records raw login cookies, Player/grant IDs, contact data, balances, signatures or token-bearing URLs.
- Asset versions propagate through the affected module import chain so browser caches receive the changed code.
- Full catalogue uses 120px top scroll clearance and retains 80px bottom clearance. This clears the captured 112px sticky header after start-aligned scrolling while preserving the link's size, normal page placement and destination.

The original catalogue IDs and verified title/studio remaps remain intact. Official ETB Play continues through the provider's real-session API and the existing canonical Player identity and wallet. Catalogue membership is not proof that an upstream provider has enabled or rendered a title.

## Preserved boundaries

The 37-module v146 foundation is retained. Five original modules change: `assets.mjs`, `dashboard-patch.mjs`, `play-shell.mjs`, `readability.mjs`, and `worker.mjs`. Two helpers are added; the other 32 original modules are byte-identical. The complete runtime still contains 39 modules.

The callback observer forwards the original signed Request exactly once and returns the same Response. The Play observer also forwards once. Callback and Play diagnostics run in the background and cannot substitute an authorization result, retry a provider POST, revive an ended grant or change a financial response.

No Railway/private wallet source, account, balance, settlement rule, route assignment, binding, Durable Object namespace or catalogue entitlement is replaced. The existing provider main module remains `stability-entry.mjs`.

## Reproducible verification

From the repository root:

```sh
node provider-csa/play-routing-20261210/verify.mjs
node --experimental-vm-modules --test provider-csa/play-routing-20261210/worker/*.test.mjs provider-csa/play-routing-20261210/client/*.test.mjs
```

The verifier checks the complete module manifest, the 32 retained original modules, every changed asset hash and import reference, and all module syntax. The existing 36 tests use isolated mocked requests, callbacks and browser state. They make no production wager or financial operation.

The compact evidence in `evidence/mobile/` separates the previously captured live v148 geometry from the reduced source fixture. At 320 × 800, the live capture showed a 130 × 44px Full catalogue link and sticky header rows totaling 112px. In the fixture, the original 80px scroll margin placed the link at y=80.25–124.25; its center hit the local-time bar. With 120px top clearance it moved to y=120.25–164.25 and all five tested points reached the link. Center-aligned scrolling was already clear. This confirms the automatic-scroll case, not the identity of an unspecified obstruction on the owner's device. Live injected hit-tests were blocked by CSP, and that protection was preserved. Recheck the completed published view at 320px before reporting a live layout fix.

The workflow `.github/workflows/play-routing-v146-20261210.yml` repeats those checks on the exact source commit. It does not deploy.

## Publication

Upload only the 39 `worker/**/*.mjs` modules listed in `manifest.json`; exclude all `*.test.mjs`. Use `stability-entry.mjs`, retain all 16 existing bindings and original runtime exports/settings, verify the staged version, then activate it. Existing source/binding identity must match the recorded baseline before upload.

Record the actual Git commit, Cloudflare version/deployment, live asset checks and authenticated launch outcome in `publication.json`. A successful upload or HTTP200 alone must not be described as successful provider gameplay.
