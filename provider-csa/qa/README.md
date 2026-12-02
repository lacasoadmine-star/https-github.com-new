# CSA gallery browser checks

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
