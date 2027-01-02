# Desktop game sessions on all devices

This change starts from the v260 Games release at 41ac7ef85a48a9afa373a5cb6426fd78334a635e. It keeps the All Games and Play Now updates. The build checks all 51 input modules. Only worker.mjs, etb-session.mjs and play-shell.mjs change.

New real Play requests use the desktop device profile for both the dashboard and the launch API. Admission, coalescing and the outbound session agree on that profile. The provider catalogue continues to report its original capabilities. Existing receipts keep their original provider URL and grant until normal expiry or exit. No session is automatically reopened or replayed.

The game document requests a 1024 CSS pixel viewport on phones. A versioned second stylesheet fits a landscape-sized frame into the safe area. Screen rotation does not recreate the frame. Portrait screens may show margins and smaller controls. Provider code still owns native fullscreen, rendering, available bets, promotions and currency display. A studio may also detect a mobile browser independently. No change to the lobby viewport, account identifiers, wallet paths, original game content or return flow is included.

## Isolated tests

Use the reviewed v260 module directory, a current public CSA games array and Node 24. The CSS check uses Python with tinycss2.

    node build.mjs /path/to/v260 /tmp/desktop-games
    node test-session.mjs /tmp/desktop-games /path/to/games.json strict
    SW_CHECK_ALL_LAUNCHES=1 node test-games.mjs /tmp/desktop-games /path/to/games.json strict
    python3 check-frame.py /tmp/desktop-games

External sessions, grants and wallet actions are fixtures. The layout test checks CSS structure and geometry. Live signed-in visual verification is separate. Retain the original entry point, bindings and runtime when uploading, compare full before/after hashes and preserve active grants. No provider credentials or private URLs are included here.
