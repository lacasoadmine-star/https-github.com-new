# Player Games from the v252 baseline

This overlay uses all 50 original modules of Cloudflare superwin-studio-provider v252. The base comes from c19718717d775032313d3341e72a5a767b31bb84 and the private reviewed Worker export. Use that revision's provider-csa/etb-device-20270102/assemble.mjs in strict mode. Keep the Worker export and production credentials outside Git.

Only the lobby import graph, public catalogue startup, Winners drag handling and explicit Play control change. A late game, login redirect or document response cannot navigate after closing or replacing the selected sheet. Cancellation only retires browser navigation. The server can finish an already accepted launch. No automatic retries of Play are added. Static hints are optional and cannot open a game.

All Games resets filters. A public first page that fails can retry after 300 ms with bounded backoff and recovery on return to the foreground. Public reads retain their admission checks and response validation. No automatic retry on access denials. A first read stuck without a response is limited to five seconds before reconnecting. This deadline applies only to listing data.

The signed provider launch, native game document, permissions, device handling, callback, receipt and ETB account code are identical to v252. Provider contents and per-operator offers are outside the control of these dashboard files.

## Verification

Use Node 24 with jsdom 26.1.0 available. Supply the approved base folder and two public lobby captures named 0.json and 48.json. Supply the official game listing as an array for the isolated launch test.

    node build.mjs /path/to/v252 /tmp/reviewed-games
    node check.mjs /tmp/reviewed-games
    node check-catalogue.mjs /tmp/reviewed-games /path/to/lobby
    SW_CHECK_ALL_LAUNCHES=1 node allround.mjs /tmp/reviewed-games /path/to/catalogue.json strict

The launch test replaces external requests with fixtures. Compare all module hashes with the platform readback and preserve the same Worker entry point, runtime, bindings and exports before directing any traffic to the new version.
