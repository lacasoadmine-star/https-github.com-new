# Exact72 mobile source and asset checkpoint

This is preparation for the existing ordered queue, not another game build or an
acceptance list. `index.json` preserves all72 names/ordinals from the authoritative
roster and execution ledger. Every game has its own `games/NN-sourcekey/index.json`.
No game is marked DONE. Reserved IDs/routes, historical implementations and current
phone observations remain separate. A linked old inventory is not proof of native
mobile parity.

## Rebuild and verify

Run from the repository root:

```sh
python codex-work/resume72-20261129/mobile72/checkpoint.py build
python codex-work/resume72-20261129/mobile72/checkpoint.py verify
```

The helper reads the three existing queue/source inventories and the explicit
`source-overrides.json`. It writes only this `mobile72` folder. It does not alter
the execution ledger, routes, runtime, backend, model, wallet or release gate.
Provider media references retain their original provenance. Source packages are
inspected for actual files; source presence never proves deployed gameplay.

## Collect the next game's own public media

Open that game's currently verified official DEMO in a separate browser context.
Record the catalogue link, exact public launcher, selected mobile frame, viewport,
touch/UA setup, resource responses and controls actually observed. Do not use a
Player account, invent a URL from a game name, or transfer another game's art.

Save the exact observed public media URLs in that game's `observed-public-urls.json`.
Its `origin`, `pathMarker`, `sourceKey`, and each URL's discovery evidence define
the collection boundary. Loaded CSS references and public audio-index declarations
are distinguishable from resources actually requested by the rendered state.

`collect-public-assets.mjs` exports a Playwright function that fetches only those
recorded public media URLs, using credential-free GETs in the observed game frame.
It returns SHA256, byte size, MIME, status and optionally base64. It never sends a
round command or returns provider JavaScript. Keep response bodies in a local pipe
or file, not in chat. For large outputs select bounded subsets of the recorded URL
list; preserve the complete provenance file.

Transport each successful file to its expected `assets/` path with `.part` appended.
Write the metadata list without base64 to `evidence/transport-batch-NN.json`, then run:

```sh
python codex-work/resume72-20261129/mobile72/checkpoint.py accept --game mineisland2 --metadata codex-work/resume72-20261129/mobile72/games/03-mineisland2/evidence/transport-batch-01.json
```

`accept` refuses cross-game origins/paths, scripts, session-bearing URLs, path
traversal, unobserved URLs, failed HTTP responses, changed existing files and byte
hash mismatches. It atomically promotes verified files and updates that game's
manifest. A404 probe is evidence about that reference only; it does not establish
that a visible phone control is broken.

## Mine Island2 checkpoint

The current collection contains the complete observed mobile sprite sheet, the
native binary Spine skeleton/atlas and every atlas texture page, number/logo art,
own fonts and declared accessible audio. Native skeleton format is `.skel`; no
JSON route was guessed. See `games/03-mineisland2/phone-observation.json` for exact
phone control scope, sound-state observations, reference inconsistencies and gaps.
Reference screenshots are evidence; they must never replace runtime gameplay.

Create or reproduce the lossless archive with:

```sh
python codex-work/resume72-20261129/mobile72/archive.py --game mineisland2
```

The archive preserves every original byte, includes a member SHA256 manifest,
uses deterministic ZIP metadata, and is split into parts of at most200KiB for the
existing repository transport. `source-archives/mineisland2/archive.json` records
part order, sizes and hashes. Concatenate parts in order, verify the whole archive
hash, extract, then verify `MEMBERS.sha256.json`. The local expected Git blob hashes
are not claims of a remote upload. No remote mutation is performed by these tools.
