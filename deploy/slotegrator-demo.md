# Slotegrator demo catalog

The existing Player and Admin portals share a cached Slotegrator catalog. The
import target is 2,000 actual merchant game UUIDs. The displayed count is the
number imported, even when the merchant has fewer games. Provider demo support
is confirmed only after a successful launch; the catalog does not guarantee it.

## Configuration

Set these variables on the existing FastAPI server, outside source control:

| Variable | Source or purpose |
| --- | --- |
| `SLOTEGRATOR_MERCHANT_ID` | Merchant ID issued by the integration manager |
| `SLOTEGRATOR_MERCHANT_KEY` | Secret Merchant Key issued by the integration manager |
| `SLOTEGRATOR_BASE_URL` | Exact HTTPS Base API URL issued by the integration manager |
| `SLOTEGRATOR_CACHE_DIR` | Optional persistent writable directory shared by backend workers on the same server |
| `SLOTEGRATOR_RETURN_URL` | Optional trusted absolute HTTPS Player casino URL |

Blank required values leave the integration pending. These environment variable
names are application configuration names; the API manual calls them Merchant
ID, Merchant Key, and Base API URL. Documentation examples are not account
credentials. Demo launch requires the issued credentials too.

The supplied provider conversation says test environment access is supplied
after payment of the setup fee. Neither that conversation nor the supplied API
manual contains this merchant's credentials or a confirmed 2,000-game catalog.

## Import and launch

1. Configure the existing backend and restart it using its normal deployment
   process. Use a persistent cache volume; the default cache is under
   `work/slotegrator-cache` in the repository.
2. Sign in as a Superadmin and open `/admin/casino`. Start catalog synchronization.
   Refresh its status to check progress or a sanitized failure message.
3. The importer requests pages of 50, at no more than one catalog request per
   second, until it reaches 2,000 unique games or the end of the merchant catalog.
   A failed import retains the previous complete catalog. Overlapping imports on
   the same server are blocked with a file lock.
4. Games and image bytes are cached on the backend. Browsers receive only local
   image URLs. Failed image downloads use a placeholder; aggregator image URLs
   are never published by the frontend.
5. Players open `/player/casino`, search or filter the cached catalog, then select
   **Play Demo**. The backend signs `POST /games/init-demo` and validates the
   returned HTTPS launch URL. Unsupported demos and provider errors remain
   visible as errors, without falling back to cash play.

**Play ETB** remains disabled with **API sugaya**. Its backend endpoint rejects
requests without calling `/games/init`, accepting provider callbacks, or changing
wallet balances. Real-money integration, ETB settlement, and production
activation are separate unfinished work.

The existing Multi Hot 5 canvas prototype is linked as a local visual practice
demo. It is not an official Slotegrator game and is excluded from the import
count. Practice spins never deduct or credit wallet funds.

## Production handover

Give Slotegrator every actual production backend outbound IP for their whitelist,
including all servers and replacement IPs after infrastructure changes. A Cloud
development computer's IP is not evidence of a production egress IP.

The cache lock coordinates workers on one server. Separate servers require a
shared synchronization strategy and a persistent shared cache before scaling
this importer across machines. A killed background import can be restarted from
the Admin portal; the previous complete catalog remains available.

## Verification

```bash
python -m pytest -q
node --test tests/frontend-regression.test.mjs
npm run build
```

Backend tests use disposable SQLite databases and mocked provider requests.
They verify signing, pagination, cache preservation, role restrictions, and ETB
blocking. They do not establish live provider access or certify 2,000 playable
games. Do not run `setup_and_run.sh` or destructive seed/reset helpers against
an existing database to test this feature.
