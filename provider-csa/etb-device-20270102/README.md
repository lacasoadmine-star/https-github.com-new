# Superwin ETB launch and display

Use the integrated provider version 248 as the source for this transformation. The input is a private local JSON map of module names to exact source. Keep private bindings, account credentials and launch URLs out of this repository. The digest file records the reviewed source and output modules. Do not roll back over newer work.

Run `node assemble.mjs input.json temp-output strict` then `node verify.mjs /absolute/temp-output games-array.json strict`. The second input is a JSON array of public CSA game records. The check uses fixtures for all account, wallet, login and provider responses. The observation stage is only for verifying which registration fields the provider returns before activating strict mode.

- Only the stable account player ID and ETB go to CSA. The signed provider callback supplies the balance from the existing wallet in integer minor units. A launch never sets a balance. New sessions require the same player ID, real mode and ETB in the reply. The provider controls the inside of its cross-origin frame.
- Mobile-capable games use the requesting device. Desktop-only games use the desktop profile. The display uses the dynamic viewport and safe areas.
- Historical winners use exact archived game IDs exclusively for display. The enabled catalogue and the existing launch authorization remain separate.
- Transient account lookups can recheck registration. An inactive account, wrong wallet URL or low provider credit remains blocked.
- The Railway change scopes the PostgreSQL row lock adjustment to a single Play state query. It leaves the wallet balance and financial row locks intact. A credit without a grant gets an additional bounded check for a matching paid round. The health sample for historical cashback is read only.

Retest real devices with operator-authorized test accounts. Compare the dashboard and the studio view for the same session and timestamp. A matching API reply cannot verify the studio's final rendered currency or any external conversion. Confirm rejected callbacks with the original provider history before any settlement action.
