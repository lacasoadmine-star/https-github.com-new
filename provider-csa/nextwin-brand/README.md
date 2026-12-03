# Superwinn public portals

The current requested name is **superwinn.net**. Player: `https://superwinn.net/`; Agent and owner dashboard: `https://agentsystem.superwinn.net/`. The earlier Nextwin name was superseded. The existing Worker URLs and provider wallet callback remain compatible.

The Player uses a light ivory/blue palette with cyan/gold accents and a small CSS diamond wordmark. Only the Player root loads these two presentation assets; Agent colors stay intact. Public navigation labels and known portal links use the owned domains, retaining paths, query strings and fragments. API callbacks, downloads, provider URLs, relative game links, accounts and financial data are preserved.

Exact owned host aliases reuse the original portal handlers and sessions. Same-origin requests are mapped to the existing canonical origins; foreign origins retain their original refusal. Existing host-only sessions are not copied between domains. The Agent funding adapter maps only the known Agent aliases to its original canonical origin and retains the exact active Lacaso identity check.

Domain publication extends only the two existing public Access applications with the exact owned hostnames using their existing reusable policy. It points the root API route to the existing Player Worker and adds the exact Agent route. DNS, wildcard routing, other Access applications, backend services, wallet, balances, game runtime and provider callback configuration remain intact. See `evidence/domain-config.json` for before/after metadata and `evidence/browser.json` for read-only presentation checks.
