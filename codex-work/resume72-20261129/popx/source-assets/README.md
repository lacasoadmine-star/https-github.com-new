# Pinned public PopX media

This checkpoint preserves all153 current public PopX assets, including the original animation data, audio, board art, buttons and fonts. The exact source URLs and logical roles are in `../asset-collection.json`. Provider application JavaScript is excluded.

Restore the original paths after checkout:

```sh
node codex-work/resume72-20261129/popx/source-assets/restore.mjs
```

The six JSON parts contain one lossless gzip payload. The restore command verifies every part, the combined compressed and decompressed payloads, and every original file's size and SHA-256 before writing. It also verifies the source collection hash and refuses to overwrite a different existing asset. All files restore under this game's own `assets/` directory.

This is a source checkpoint. It enables reproducible builds; it does not mount a game route or establish live betting readiness.
