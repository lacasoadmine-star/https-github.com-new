# Deep-game Play keeps the original login continuation

The existing deep-game entry form submitted `mode=real` without remembering its
chosen game. After the server's genuine HTTP 401 response, the original lobby's
login continuation found no pending intent, discarded `return_to`, and left a
guest in Games. This was reproduced live for Multihot5 and JetX.

The existing form now records its public route in the same per-tab storage key
already used by dashboard Play. It retains its original form POST, mode field,
double-submit guard and Back/pageshow behavior. The original native login and
Player/session/account checks decide whether any subsequent launch is allowed.
No session, token, identity, amount, probability, wallet or authority is stored.
Foreign origins, query/fragment URLs, demos, non-POST forms and duplicate mode
fields cannot become continuation intents. Loading a bookmark alone records no
intent and starts no game. Storage failure retains the original form behavior.

An outer three-module wrapper keeps all 42 active Provider161 modules exact. It
changes only the known entry script and gives that script a fresh URL on the
existing deep-game form. Provider requests, POST bodies, callbacks, authenticated
game shells, dashboard assets/text, native navigation, bindings, namespaces,
SQLite exports and runtime configuration remain unchanged. No migration or
new service is required. Build with:

```sh
node provider-csa/guest-play-entry-20261212/build.mjs VERIFIED_PROVIDER161_DIRECTORY EMPTY_OUTPUT_DIRECTORY
```

`baseline-manifest.json` guards every retained module. The main module is
`guest-play-entry-20261212/entry.mjs`.

Validation includes seven behavior/transport checks and an actual workerd check.
Six actual-site candidate cases (two game IDs at 320, 390 and 1280px) override
only this one script, perform one original guest Play POST, and reach the
original phone/password login with the correct per-tab route, no email field,
page error or horizontal overflow. Original presence POSTs remain allowed.
These candidate cases use an asset override and are not published-live or paid
gameplay evidence. Repeat `browser-qa.py --live` without interception after
activation. No production account, login, wager, credit or withdrawal is created.

The separately deployed wallet correction remains pinned to `39b7e2f96d728fc69105a706b72d6e21f98b3d0f`;
never reconnect it to this Provider branch. Its Railway deployment is
`f0706371-927c-4efe-ba07-09dae69175cb` (SUCCESS). All 136 rollout health probes
returned HTTP 200/ETB ready, with its original private source, configuration and
unrelated staged environment patch retained. CI48899802523 passed; its isolated
1,000-Player burst had 5,000 HTTP200 callbacks, p99 6770ms, maximum 7341ms and
zero ledger imbalance. The same unchanged burst failed on the Cloud computer,
so neither arbitrary live capacity nor a universal 500ms response is certified.
