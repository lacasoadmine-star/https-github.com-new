# PopX native animation R1 evidence

This lossless archive contains the three 390px synthetic `.invalid` phone captures returned by the first native animation probe. It excludes every authenticated Player capture and user-uploaded video. Run `node restore.mjs` from this directory to validate all hashes and restore missing original JPEGs; existing unequal files are refused.

R1 failed on the fractional-clock cashout-window renderer error, which the preserved R2 source corrected. R1 images were reviewed in the original session. The later R2 probe returned four images, but its raw report and images were not persisted before the execution runtime was lost. They are not reconstructed or claimed present in this archive. The concise R2 observation remains in `../../release/runtime-recovery-20261129.json`.

Archive verification during recovery: three original images, 207,612 bytes, zero files restored because originals were intact. This is preservation verification, not a new gameplay test or production deployment.
