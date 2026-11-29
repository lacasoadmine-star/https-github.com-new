# Mine Island2 — six-round image transport

This new directory preserves exactly the three public DEMO JPEGs from the frozen six-round mobile action addendum. It is an additional transport for the source checkpoint. The original JPEGs, evidence JSON, exact72 inventory and earlier83-file media archive remain unchanged.

`mineisland2-six-round-images.json` is ordinary UTF8 JSON text containing canonical base64 for each JPEG. Commit the JSON as text; do not base64-wrap the entire JSON file. The three decoded members total160,433 bytes. The archive is215,765 bytes and has SHA-256 `df4ac044e840806039475024748ad2ae764fe787c9d3f37288266a6070085f47`.

## Verify without writing images

From the repository root:

```sh
node codex-work/resume72-20261129/mobile72/games/03-mineisland2/rounds-evidence/git-media/restore.mjs --verify-only
```

## Restore the original image paths

```sh
node codex-work/resume72-20261129/mobile72/games/03-mineisland2/rounds-evidence/git-media/restore.mjs
```

To restore elsewhere, add `--output /absolute/directory`. The helper uses only Node builtins. It checks the frozen archive pin, every decoded member, the source-evidence pins and the recorded facts before writing. All existing destinations are preflighted before creating any output; exact existing files stay unchanged, mismatched files and symlinks are refused. New files use exclusive creation and are rehashed after writing.

## Frozen observed facts

- Six accepted0.10 DMO rounds, ten accepted JUMPs and three accepted COLLECTs.
- Three credits of0.15 DMO; final native balance19,999.85 DMO.
- All six rounds settled; native PLAY was ready.
- The one native run stopped at its time budget before a seventh round.
- No Player, paid ETB or AUTOSTART actions; no portal behavior was verified.

The archive does not add gameplay observations or mark the game DONE. `index.json` contains archive/member hashes and expected Git blob SHA-1; `verification.json` records the successful lossless restore and refusal checks. The restore helper never opens a browser or starts a game.
