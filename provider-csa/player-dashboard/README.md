# Superwin player dashboard

The existing superwinn.net home document loads this presentation through its existing same-origin title script. The query string on the former script URL missed the exact Worker route and returned 404. The new URL uses the existing /seo-title.js route. The server retains the original title code, CSP, metadata, icons, sitemap, manifest and PLAYER service binding. A preload starts the existing Superwin hero image during HTML parsing.

The dashboard uses the existing React login, registration, account, Telebirr, Agent and withdrawal controls. Collection shortcuts select the provider catalogue's own controls. The menu waits for Back to close the drawer before changing the selected collection. The server and provider still decide title availability and the original authenticated Play form remains in charge of launch. No balance, transaction, credential, session, wallet or game engine code is supplied by this layer.

## Rebuild and verify

Use the unpacked original two-module superwin-seo-edge version 13 in a private input directory. The build checks both original SHA-256 digests. It refuses changed source. Use a separate empty output directory.

```sh
node build.mjs "$ORIGINAL" "$OUT"
node verify.mjs "$ORIGINAL" "$OUT"
QA_DIR=/tmp/superwin-candidate python browser.py "$OUT/client.js"
QA_DIR=/tmp/superwin-live python browser.py
QA_DIR=/tmp/payment python payment-browser.py
ENTRY="?view=deposit" QA_DIR=/tmp/direct python payment-browser.py
```

The Python check needs Playwright and Chromium. It uses a new unauthenticated context. The candidate check substitutes only the presentation script. The live check makes no substitutions. Screenshots go to QA_DIR. Neither check submits login, registration, game launches or financial forms. Run the repository frontend build and platform regression tests separately.

## Production

Cloudflare superwin-seo-edge version 19 serves the mobile dashboard. The original two modules and the existing PLAYER binding remain in use. On direct links the original Player services module loads the same presentation once. Payment verification goes through the existing authenticated boundary and the wallet independently checks the session.

- Active version 09f66e05-4b3e-4b17-9e8a-81869f2eacf9
- Deployment a4d85d18-b8ab-4dd4-b106-90fd54c97c43
- Additional routes superwinn.net/api/self-deposit and superwinn.net/csa-assets-r3/player-services.mjs*
- Previous dashboard version a6797b74-19de-4374-b8ec-73e1d88792ee
- worker.mjs SHA-256 5636b525ec34bb70e1ec8208cc2f45a0eb2cf4e796ff50f2ffe444db6beb0640
- identity.mjs SHA-256 6b35c22e636cd972ed8e5de71ad246953c76b9828f15596ac8b26d3eb87d691d

If rolling back to version 15, first verify the current deployment and return only the two additional routes to the original Player routes. Version 15 cannot handle those additional paths.

The mobile payment test uses a synthetic player in an isolated browser context. It blocks network writes and checks input visibility, clipboard rejection, and amount extraction at widths 320, 360, 390 and 430. The public deposit endpoint returned 401 for a signed-out read and an empty signed-out POST.

## Live limits

The sportsbook, live sports, top leagues, sport race, livestream and esports have no connected feed in the current player. Virtual Sport and TVBET are distinct existing collections. Promotions uses official Superwin updates and account offers. Other operators' incentives and payout data are not Superwin offers. The public winners endpoint intermittently returned 503. A failed initial monthly ranking can switch to recent results, then daily results, with the active period and order shown. A manual selection cancels automatic switching.

Checks used guest sessions. The native Play request for Multi Hot 5 required sign-in and displayed Login. No authenticated game, money movement, bonus award or paid round was tested. Catalogue totals count listed titles only.
