# Current video-based dashboard — original Player hostname

The active dashboard stays at https://superwin-player.apdiy61.workers.dev/.
Popular uses actual portrait artwork; GAMES retains its banner and landscape
cards; My Games shows the original saved IDs in landscape without applying
unrelated previous category filters. Existing login, wallet, withdrawal and
native game runtime are retained. No forced move to another hostname remains.

Run the existing fixture on4183, then the focused recording-flow test:

```sh
CSA_DASHBOARD_QA_PORT=4183 node provider-csa/qa/dashboard-fixture-server.mjs
# Separate terminal:
node provider-csa/qa/dashboard-video-browser-check.mjs
node provider-csa/qa/dashboard-navigation-browser-check.mjs
node provider-csa/qa/dashboard-fast-browser-check.mjs
```

The12 focused recording-flow cases and25 cache/performance cases pass. The
public-only cache is v2 (six entries,480KB,one-day expiry); obsolete public v1
entries are removed. The local image fixtures are labelled. Actual production
artwork/original-host routing evidence is in
`../evidence/live-original-dashboard-release27.json`. This guest tour does not
claim authenticated studio gameplay or a financial settlement.

Earlier release descriptions below retain their historical evidence.

---

# Paged dashboard performance and interaction checks — current

The current dashboard requests only48 public game DTOs at a time from `/api/csa/lobby`. It does not download all11,913 records before mounting. The existing card, detail, favourite action and Play Now route functions are retained. Saved game IDs remain valid across pages; all displayed records still require an actual admitted CSA ID.

```sh
node --test provider-csa/qa/dashboard-patch.test.mjs
CSA_DASHBOARD_QA_PORT=4183 node provider-csa/qa/dashboard-fixture-server.mjs
# Separate terminal:
node provider-csa/qa/dashboard-fast-browser-check.mjs
# Focused regression for original Popular navigation and gallery remount:
node provider-csa/qa/dashboard-navigation-browser-check.mjs
```

The fixture uses only loopback and explicitly labelled image/control fixtures. It includes the prior public presentation source from commit71483ad under `fixtures/dashboard-speed-baseline/` to make the before/after comparison reproducible. The baseline is served only when the QA cookie requests it; it is not part of the production bundle. Both old full JSON and new paged JSON use gzip when requested by Chromium. The controlled comparison applies300ms latency,128KB/s download and4x CPU throttling to the catalogue component; it does not represent the complete production app or a field Core Web Vitals score. The report records compressed payload and received bytes alongside decoded size and observed shell/card timing.

The browser suite checks actual page requests, original detail/Play routing, append-only48+48 pagination, remote studio/category/search counts, delayed-response cancellation, off-page favourites surviving reload, precise catalogue-only cache bounds, API-offline messages and responsive mobile/desktop geometry. Only public catalogue pages/metadata are cached (six entries, at most480KB, one-day expiry). It caches no login, balance, wallet movement or session. The offline case assumes the shell is available and the catalogue API is unreachable; it does not claim an offline first visit or offline betting. Images outside the viewport remain deferred.

Current evidence: `artifacts/dashboard-fast-report.json` and `dashboard-fast-*.png`. These are controlled component results. Production artwork/network and real financial acceptance must be checked separately by the parent release.

The navigation regression reproduces the original Popular handler clearing the
gallery host, then remounts the same component. It verifies that Popular keeps
the original GAMES host while selecting casino presentation and that GAMES
returns to compact presentation. It makes no production or financial calls.
The current live guest tour is in
`../evidence/live-reference-fastgames-release25.json`; authenticated play remains
blocked for the reported new player by upstream `PLAYER_CONTACT_REQUIRED`.

Direct native Play now uses one POST `/api/csa/launch` with the original cookie;
the server retains authentication and canonical ETB validation. It does not
first fetch `/api/csa/play-context`. Run
`node provider-csa/qa/game-wallet-browser-check.mjs` for13 isolated browser cases,
including optional-context failure, guest rejection, native iframe entry and
no duplicate launch after visibility changes. Current live route evidence is
`../evidence/live-direct-play-release26.json`. That guest check does not prove
authenticated studio rendering or successful financial settlement.

---

The earlier sections below describe historical presentations and their retained evidence, not the current entry point.

# CSA existing-dashboard browser checks

The current accepted integration uses `dashboard-patch.mjs` to extend the original All Games catalogue, card renderer, detail dialog and Play Now links. It adds no separate gallery or dashboard section. The patched source counts all 11,913 new provider games and all 74 retained entries, renders 96 at a time, and resets pagination on the existing search/filter controls.

```sh
node --test provider-csa/qa/dashboard-patch.test.mjs
node provider-csa/qa/dashboard-fixture-server.mjs
# Separate terminal:
node provider-csa/qa/dashboard-browser-check.mjs
```

The fixture runs at `https://127.0.0.1:4181`, uses the original fetched lobby/CSS/catalogue files in `fixtures/`, and keeps provider covers/game routes isolated. The three source tests establish that the original card, sheet, favorite and launch functions remain byte-identical. The 16 browser checks passed at 1280×900 and 390×844. Their exact patch/base hashes are in `artifacts/existing-dashboard-report.json`; the `existing-dashboard-*.png` screenshots were visually reviewed. These are not production session, artwork or financial acceptance results.

## Earlier standalone gallery checks

The following checks are retained as historical evidence for the earlier standalone presentation, which the current user instruction supersedes.

The fixture serves the compiled `assets.mjs` and the actual Worker catalogue-filter branch. It uses the committed public catalogue snapshot: 11,913 provider game IDs and 62 studios. Network access from the browser is restricted to loopback. Cover images carry an **ISOLATED COVER FIXTURE** marker, and every successful launch opens a local control fixture.

No provider credential, account, wallet movement or production wager is used. These checks establish the gallery's layout and control behavior, not real provider artwork/session delivery or financial settlement.

Generate the ignored loopback certificate, run the fixture, then the browser check:

```sh
cd provider-csa/qa
openssl req -x509 -newkey rsa:2048 -nodes -days 2 \
  -keyout fixture-key.pem -out fixture-cert.pem \
  -subj '/CN=127.0.0.1' -addext 'subjectAltName=IP:127.0.0.1'
node fixture-server.mjs
# Separate terminal, with the workspace Playwright dependency available:
node browser-check.mjs
```

The check currently uses the installed Chromium at `/usr/bin/chromium` and Playwright in the Cloud runtime dependency directory. It tests 1280×900 and 390×844. `artifacts/browser-report.json` records exact source hashes and 26 checks covering 48+48 pagination without duplicate IDs, studio/category/search filters, empty-state recovery, selected-ID/device demo requests, actual iframe input, fullscreen/close, precise login/wallet/credit/refusal errors, same-origin cookies, no client credential literals, no page errors and retained old lobby routes.

The four screenshots in `artifacts/` were visually inspected. The mobile gallery has two bounded columns; the desktop gallery has five. Fixture cover text may be cropped by the product's `object-fit: cover` geometry; it is deliberately not provider artwork evidence.
