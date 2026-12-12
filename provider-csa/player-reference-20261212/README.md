# Superwin Player identity and reference navigation

The supplied Zplay clips open the original studio after a single explicit Play.
The supplied Superwin clip shows the same official game inside an additional
44-pixel page header. A separate screenshot shows a recoverable launch page.
The current production root also has duplicate descriptions and canonicals and
the browser title changes to `Superwin | Player Games`.

The active SEO deployment is the older version
`2b67c2f9-8c0e-4438-9ec0-56230dbc98aa`, even though a newer identity source
was uploaded. The new SEO source normalizes the original Player head once,
uses `Superwin` and `https://superwinn.net/`, and omits the title observer script.
The same original Player service receives the unchanged request and cookies.
The retained favicon, robots and sitemap endpoints remain available.
Search engines choose their own result name/ranking and need a recrawl.

The Provider release starts from the exact 45 modules of active version 165
`804e2ffe-66b3-474f-a43a-a1c43f1396e9`. Seven modules change and 38 retain
their exact bytes. Native POST forms replace detail/hero Play links so the
original ETB launch remains usable without waiting for a click interceptor.
Duplicate submission is blocked, the hidden `mode=real` field stays successful,
and Back restores the control. One listener handles restored forms. The
existing navigation controller remembers native form submissions as well as
links, retaining search, studio, loaded rows and scroll position after Back.
Updated asset import versions avoid older cached presentation modules.
The game iframe fills the visible viewport; the original retry control is
available when a session genuinely needs recovery. No provider rejection is
turned into a fake successful game or automatically replayed provider POST.

Mobile sheets scroll within the visible viewport, reserve safe-area space,
and keep the support launcher out of the game-detail controls. Existing
like/favourite data, native account controls and navigation remain intact.

## Financial evidence and limits

The current wallet deployment is unchanged. The available operational logs
contain actual signed credit callbacks as well as debit callbacks; their
counts do not establish an RTP or prove that every winning round settled.
Historical `STATE_ENDED` heartbeat refusals also appear. OAuth does not expose
database credentials, and no authenticated Owner inspection or particular
customer round is available in this task. Missing-win reconciliation remains
unverified. No deposit history, balance, ledger, provider outcome or RTP is
rewritten and no production financial test record is created.

## Validation

Build with `node provider-csa/player-reference-20261212/build.mjs OUTPUT`.
Set `SW_REFERENCE_BUILD` and `CSA_CONTINUITY_MODULE_DIR` to that absolute
output path, `AGENT_JSDOM` to jsdom's entry and `MINIFLARE_MODULE` to
Miniflare's entry, then run this directory's Node tests.
The tests exercise native form submission, repeated taps, restored Back,
invalid paths, exact HTML identity, real workerd launch/GET handling and
multi-game identity continuity with isolated transports only.
The existing CI workflow retains the full session/ledger, backend and three
frontend-build checks and adds these focused regressions.
