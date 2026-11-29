# Mine Island2 archive as UTF-8 Git content

`chunk-01.json` through `chunk-07.json` are ordinary UTF-8 JSON files. Each contains
a canonical base64 string representing a consecutive slice of the accepted ZIP.
Upload these JSON files as **text content** through the existing Git tree workflow;
do not base64-encode the JSON itself. The largest complete JSON file is1,600,293
UTF-8 bytes/characters, below the1.8MB payload limit.

Also preserve `index.json`, `members.sha256.json`, `restore.mjs`, this README and
`verification.json`. `index.json` pins each text file, its decoded slice, its offset,
and its expected Git blob SHA-1. Local expected blob hashes do not claim an upload.

The source archive and original40 binary parts are unchanged:

- Archive: `mineisland2-public-media.zip`
- Bytes:8,170,127
- SHA-256:`f74bdbf4cfb72c8a712707c09478bc74442b7ce3276457837f90c27c684c2c05`
- Source members:109, plus the internal member manifest

## Verify without writing output

Node18 or newer is sufficient; no packages or network access are needed.

```sh
node codex-work/resume72-20261129/mobile72/source-archives/mineisland2/git-media/restore.mjs --verify-only
```

This validates all seven UTF-8 files and their base64 slices, reconstructs the ZIP
in memory, verifies its exact pinned length/hash, checks ZIP CRCs and structure,
and validates every one of the109 original member SHA-256 hashes. No extraction
or output directory is created in verify-only mode. With no options, the script
also defaults to verify-only.

## Restore the ZIP at its original location

Run from the repository root:

```sh
node codex-work/resume72-20261129/mobile72/source-archives/mineisland2/git-media/restore.mjs --archive-only --output codex-work/resume72-20261129/mobile72/source-archives/mineisland2
```

An existing identical ZIP is left untouched. A mismatched existing ZIP causes an
error before any output is written. All109 member hashes are still validated in
archive-only mode.

## Restore the source media and evidence

```sh
node codex-work/resume72-20261129/mobile72/source-archives/mineisland2/git-media/restore.mjs --output codex-work/resume72-20261129/mobile72
```

This writes the reconstructed ZIP, `MEMBERS.sha256.json`, and the original
`games/03-mineisland2/...` member paths. It prevalidates every chunk, the archive,
all members and every existing destination **before creating any output**.
Existing identical files are left untouched; any mismatch aborts the operation.
Absolute/traversal paths, duplicates, symlinks, unsupported ZIP structures and
unlisted members are rejected. New files use exclusive creation, so a file that
appears after preflight cannot be overwritten. An unrelated filesystem I/O failure
can leave newly created files; rerunning safely reuses only exact matching files.

This transport does not deploy or install a game, update Git, change the queue,
or modify a wallet/backend/release gate. It only preserves the already reviewed
public Mine Island2 media and reference evidence.
