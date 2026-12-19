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
```

The Python check needs Playwright and Chromium. It uses a new unauthenticated context. The candidate check substitutes only the presentation script. The live check makes no substitutions. Screenshots go to QA_DIR. Neither check submits login, registration, game launches or financial forms. Run the repository frontend build and platform regression tests separately.

## Production

On 15 December 2026 the existing superwin-seo-edge Worker moved from version 13 to 14 and then to 15. Version 15 fixes menu Back handling for Live Casino and Virtual Sport and separates support from the scroll control. Both deployed modules were read back and compared with the output. Existing Cloudflare routes and service bindings, Railway workloads, databases and the provider were preserved. Only worker.mjs and identity.mjs are uploaded. The intermediate client.js file is for testing.

- Active version a6797b74-19de-4374-b8ec-73e1d88792ee
- Deployment e79c8abc-1551-4193-993b-24d35131c9ed
- Original version 46e1a162-082b-4392-baee-0ac45b1d3011
- worker.mjs SHA-256 78cd7dc1786e2f9b63c8633f82ba06f62867bd0eeaabe291e838ec821268ce38
- identity.mjs SHA-256 6b35c22e636cd972ed8e5de71ad246953c76b9828f15596ac8b26d3eb87d691d

For rollback, first check that version 15 is still serving the root. Restore the original version on this Worker alone if necessary. Do not roll back other services.

## Live limits

The sportsbook, live sports, top leagues, sport race, livestream and esports have no connected feed in the current player. Virtual Sport and TVBET are distinct existing collections. Promotions uses official Superwin updates and account offers. Other operators' incentives and payout data are not Superwin offers. The public winners endpoint intermittently returned 503. A failed initial monthly ranking can switch to recent results, then daily results, with the active period and order shown. A manual selection cancels automatic switching.

Checks used guest sessions. The native Play request for Multi Hot 5 required sign-in and displayed Login. No authenticated game, money movement, bonus award or paid round was tested. Catalogue totals count listed titles only.
