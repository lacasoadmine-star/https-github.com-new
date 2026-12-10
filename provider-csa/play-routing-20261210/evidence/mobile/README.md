# Mobile evidence

`live-320-geometry.json` contains direct measurements from the previously served v148 public Games page. The captured DOM reported 11,913 games; the link was 130 × 44px. These are historical measurements of that view, not a fresh audit of the later rollback.

`reduced-layout-fixture.html` reproduces the relevant captured dimensions and source CSS without any account, game, wallet, or network action. `measure-layout.js` supplies the five-point hit-test function. `reduced-320-measurements.json` records the actual Cloudflare Browser Rendering result.

| 320 × 800 fixture | Link bounds | Center hit | Five points reach link |
|---|---|---|---|
| Original, start-aligned | 80.25–124.25px | Local-time bar | No |
| Original, center-aligned | 378.25–422.25px | Link | Yes |
| Candidate, start-aligned | 120.25–164.25px | Link | Yes |

`readability.patch` is the one-declaration candidate change. `candidate-metadata.json` records the module hashes and the captured catalogue count. The reduced fixture confirms the start-aligned scroll defect; it does not establish which control appeared in the owner's unspecific report. No live CSP was changed or bypassed.
