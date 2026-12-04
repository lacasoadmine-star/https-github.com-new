# Pending mail-routing approval

The purpose is an actual private Player inbox for the provider's contact field, while the Player continues to sign in only with the existing phone/password. The receiving address is tied to the original canonical Player ID, and messages appear in the existing Messages control. No personal email/profile form is added.

Prepared and tested: mailbox source and private service adapter, real local workerd/SQLite isolation, read/archive/restore, MIME/plain-text bounds, existing Notifications UI on320/390/1280, and48focused source checks. These are local fixtures, not proof of real SMTP delivery or authenticated provider gameplay.

Created infrastructure: the dedicated `nextwin-player-inbox` Worker, with transport disabled (`MAIL_TRANSPORT_READY=false`), no public inbox HTTP endpoint and no binding from the live Provider. Its new SQLite namespace is separate from wallet/security/withdrawal namespaces. The main Player Provider54 remains live.

The requested next change is Email Routing DNS for the unused **players.superwinn.net** subdomain, a literal **game@players.superwinn.net** rule connected to the private inbox Worker, and documented plus-address matching. This creates a new receiving service on that subdomain. It must preserve all existing **superwinn.net** apex MX records at Jellyfish, existing website routes, accounts, original ETB wallet and financial data.

Automatic approval review rejected the first attempt to enable subdomain DNS because the general authorization did not specifically identify this production DNS/email service change. The rejected action was `POST /zones/604a76a5f9931deb9ff17205a6971781/email/routing/dns` with `name=players.superwinn.net`. Do not retry that action, create equivalent DNS manually, or enable the managed workflow indirectly without specific user approval. Readback confirms zero DNS records on the proposed subdomain and all three original apex MX records intact.

After specific approval: enable only that subdomain and routing rule; verify DNS and actual incoming mail to an isolated owned test inbox; verify private message retrieval; then publish the original Provider adapter with the service binding only if transport works. Test the actual authenticated real ETB game launch and report its true result. A local test, valid address syntax or guest Sign in is insufficient. If the provider does not accept a real platform inbox, do not fabricate a personal address or conceal the refusal. No 4%/96% outcome or RTP configuration is part of this candidate.
