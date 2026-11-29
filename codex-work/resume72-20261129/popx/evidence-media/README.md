# PopX public and isolated browser evidence

The JSON image parts preserve the original JPEG bytes from this game’s current official free-DEMO reference and isolated `.invalid` browser fixtures. They contain no Player account screenshot, private credential or live-browser capability URL. Screenshots remain evidence; production gameplay is implemented in code.

Run `node codex-work/resume72-20261129/popx/evidence-media/restore.mjs` from the repository to verify or restore missing originals. The restorer validates all part hashes, the combined payload, every image and every existing target before writing missing files. It refuses to overwrite different evidence. `index.json` is the authoritative part list and records per-image bytes and SHA-256.

`../pack-evidence.mjs` rebuilds this archive from the existing game-specific `reference-evidence/` and `browser-evidence/` JPEGs. Images beginning with `first-` retain the first observed candidate; `corrected-` records its subsequent fixes. File labels alone do not establish acceptance: use the accompanying JSON report, source pins, viewport, observed actions and remaining qualifications.

The original153 native artwork/audio/Spine/font files are separately preserved under `../source-assets/`; this image archive does not replace those runtime assets.
