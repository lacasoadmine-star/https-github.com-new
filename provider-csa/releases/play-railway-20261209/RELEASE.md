# Railway Play transport — candidate

The existing Player identity, one-use Play grant and original ETB payload remain unchanged. Only api.mjs differs from Provider116. A signed request goes through the existing Railway wallet /api/csa/play-session endpoint; Railway makes the single original provider POST. The private signature is bound to the original payload, timestamp and provider signature. No automatic fallback/retry, new account, wallet, public host or financial operation.

Backend source 2f1f6692804ac7ff944a1e040033f12994dfd410 retains the existing private wallet startup and compiled release byte for byte. Added transport owns only requests carrying its private proof header. Original create/open/heartbeat/end/callback handlers remain the original handler.

Seven isolated transport/security checks and four actual workerd flows pass. Existing nine isolated backend checks and all three frontend builds pass. Production game rendering is pending; do not claim all games work until live verification.
