# PopX pomegranate animation source archive

This separate checkpoint restores the frozen animation manifest and its15 public native PNG atlas pages byte for byte. The PNGs total1,813,556bytes; the original manifest adds13,240bytes. The original153-file PopX asset collection is unchanged.

The pinned manifest SHA-256 is `da028931c2c582b00e4eebdb6c910c7529fd1851ae215bd98c5537b1dce9fffe`. Its original URL, page name, byte size, SHA-256 and PNG dimensions remain in the restored manifest. `index.json` also lists every original path, byte size and SHA-256. The two JSON parts contain canonical base64 bytes and each remains below1,800,000 UTF-8 bytes. No provider JavaScript, private account data or archive ZIP is included.

From the repository root, restore to the original PopX folder:

```sh
node codex-work/resume72-20261129/popx/animation-assets/source-archive/restore.mjs
```

To reconstruct in a separate directory, pass a PopX root; the helper creates its `animation-assets/` child:

```sh
node codex-work/resume72-20261129/popx/animation-assets/source-archive/restore.mjs --output /absolute/path/to/restored-popx
```

The helper verifies all part hashes, all file bytes, the exact frozen manifest, its complete15-page inventory and the PNG dimensions before writing. It then checks every existing target. A mismatch, unexpected file type or symlink is refused before any output file is created. Matching files remain untouched; missing files use exclusive creation and never overwrite existing paths. A filesystem failure during writing may leave already written, verified files; rerunning safely recognizes those exact bytes.

`verification.json` records one independent reconstruction and the mismatched-target refusal check. This archive is source preservation; it does not install an animation runtime, publish a game, alter server mathematics or establish full native animation parity.
