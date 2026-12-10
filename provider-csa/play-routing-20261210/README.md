# Play routing from the restored v146 release

The owner first restored the 10 December 2026 07:50 EAT checkpoint, then explicitly authorized a new targeted publication to make live Play use the correct game URLs, identities and existing ETB wallet. This release starts from commit `eba94de3cdd57527eabd8f0b731b56448fe3a6d6`, Cloudflare provider146 `72108574-60ee-4351-922a-f2bd14cee385`.

## Changes

- A pending browser Play request belongs to its exact game path. Repeated taps for that game share it; a different game cannot receive the first game's launch result or submit a competing grant.
- Explicit Exit makes the provider iframe inert and removes it before returning to Games. The original authenticated, grant-specific end request uses keepalive, as browser Back already did.
- The server rejects an explicitly returned mismatched game ID before publishing a URL, redirect or receipt cookie. Omitted legacy response echoes remain supported. The existing currency, real-mode, Player, origin and grant checks remain authoritative.
- Safe correlation joins the selected game, accepted provider response, original Play actions and balance callback result. It records fixed result categories and one-way correlation values. It never records raw login cookies, Player/grant IDs, contact data, balances, signatures or token-bearing URLs.
- Asset versions propagate through the affected module import chain so browser caches receive the changed code.

The original catalogue IDs and verified title/studio remaps remain intact. Official ETB Play continues through the provider's real-session API and the existing canonical Player identity and wallet. Catalogue membership is not proof that an upstream provider has enabled or rendered a title.

## Preserved boundaries

The 37-module v146 package is retained. Four original modules change: `assets.mjs`, `dashboard-patch.mjs`, `play-shell.mjs`, and `worker.mjs`. Two helpers are added; the other 33 original modules are byte-identical.

The callback observer forwards the original signed Request exactly once and returns the same Response. The Play observer also forwards once. Diagnostics run in the background and cannot substitute an authorization result, retry a provider POST, revive an ended grant or change a financial response.

No Railway/private wallet source, account, balance, settlement rule, route assignment, binding, Durable Object namespace or catalogue entitlement is replaced. The existing provider main module remains `stability-entry.mjs`.

## Reproducible verification

From the repository root:

```sh
node provider-csa/play-routing-20261210/verify.mjs
node --experimental-vm-modules --test provider-csa/play-routing-20261210/worker/*.test.mjs provider-csa/play-routing-20261210/client/*.test.mjs
```

The verifier checks the complete module manifest, the 33 retained original modules, every changed asset hash and import reference, and all module syntax. Tests use isolated mocked requests, callbacks and browser state. They make no production wager or financial operation.

The workflow `.github/workflows/play-routing-v146-20261210.yml` repeats those checks on the exact source commit. It does not deploy.

## Publication

Upload only the 39 `worker/**/*.mjs` modules listed in `manifest.json`; exclude all `*.test.mjs`. Use `stability-entry.mjs`, retain all 16 existing bindings and original runtime exports/settings, verify the staged version, then activate it. Existing source/binding identity must match the recorded baseline before upload.

Record the actual Git commit, Cloudflare version/deployment, live asset checks and authenticated launch outcome in `publication.json`. A successful upload or HTTP200 alone must not be described as successful provider gameplay.
