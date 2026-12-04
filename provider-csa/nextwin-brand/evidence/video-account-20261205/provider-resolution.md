# Remaining real-money Play dependency

The existing original Player, canonical ETB wallet and one-tap game route are retained. Release54 removes the optional Player Personal Details form and unifies the dashboard module. It does not establish successful native production gameplay.

The signed-in request at2026-12-04T22:36:12Z (01:36 on5December in Addis Ababa) passed the original Railway POST `/api/csa/session` with HTTP200. The subsequent launch diagnostic returned HTTP400 `PLAYER_CONTACT_REQUIRED`. Three preceding session requests also returned200. The actual deployed standalone artifact already permits phone-only local accounts and omits absent email; its strict local invalid-contact response would be422, not this provider400.

The provider's current documented `POST /v1/players` and `POST /v1/sessions` require actual email and international phone for a new real-money Player. The current API account exposes no documented contact-policy mutation. Its public operator portal requires a separate email/password login; the available API key/secret do not establish access to its authenticated settings. No unsupported setting or credential was guessed.

The requested solution requires a provider-supported contract accepting the existing canonical `player_id`, international phone and ETB without personal email, address or an extra player profile form. This must be enabled or supplied by the provider for the existing operator account. Whether this provider can offer that contract has not been confirmed. Once supported, the acceptance check is an authenticated original Player's single Play producing a real ETB launch URL and visible native studio game, with the original wallet and no profile prompt. A guest Login, isolated fixture, demo or HTTP200 session-profile response alone is insufficient evidence.

No false contacts, replacement balances, shared Player identities, provider wagers, credit allocation, Railway redeployment or unrelated environment changes were made during this investigation. The unresolved provider refusal is not hidden as a cosmetic fix.

Sources: [official provider API](https://casinosoftwareaggregator.com/docs/), `server-path-audit.json`, `live-public.json`, `served-player-app.json`.
