# Managed Player contact candidate

This candidate supplies an actual platform inbox for a phone/password Player who has no email. An address is returned only by the private mailbox service after the receiving transport is enabled. Incoming messages are stored per original canonical provider Player ID and displayed in the existing Messages/Notifications component. Existing actual email, phone authentication, wallet, game outcomes and native staff notifications are preserved.

The original `superwinn.net` MX records belong to the existing mail provider and must not be replaced. The proposed receiving domain is the previously unused `players.superwinn.net` subdomain. A single literal `game@players.superwinn.net` Worker routing rule, with documented subaddress support, retains each `+opaque-player-id` recipient in `message.to`.

No alias may be supplied to the game provider until the mail rule, DNS, SMTP delivery and private inbox ownership/notification behavior have been verified. Do not replace this prerequisite with a syntactically valid but unreachable address. Do not use personal contact details from reference videos. Whether the game provider accepts a provisioned platform inbox must be checked through its actual session response; it is not established by local fixtures.

The dedicated inbox Worker has no public HTTP inbox or send endpoint. Provisioning and reads use a private service binding after the existing canonical Player session is authenticated. Messages are plain text, at most30 per Player, retained up to30 days. Attachments are not exposed; MIME is capped at256KB. Read/archive actions never alter wallet notifications or any financial record. No outgoing messages to other people are part of this candidate.

The source is prepared separately from the live Provider54. Build with `npm ci && npm run build` here. Run `node --test provider-csa/mailbox/*.test.mjs` from the repository root. Publishing the mail Worker alone must not enable the provider adapter; the original Provider bindings remain unchanged until verification is complete.
