"""Package the runnable Node wallet without historical engines, node_modules or secrets."""
from pathlib import Path
import hashlib
import json
import shutil
import sys
import zipfile

root = Path(__file__).resolve().parent
output = Path(sys.argv[1] if len(sys.argv) > 1 else '/workspace/artifacts/official-games-wallet')
output.mkdir(parents=True, exist_ok=True)
files = '''.env.example package.json package-lock.json tsconfig.json OFFICIAL-GAMES.md DEPLOYMENT.md wallet.mjs express-server.mjs
ATOMIC-IMPLEMENTATION.md local-schema.sql local-bootstrap.sql local-engine.mjs local-routes.mjs index.html server.js
dashboard-contract.mjs dashboard-overview.mjs dashboard-overview.test.mjs local-engine.test.mjs verify-curl.sh
canonical-bootstrap.sql migration.sql schema.sql contract.mjs contacts.mjs handler.mjs postgres.mjs
official-contract.mjs route-contract.mjs standalone.mjs function-entry.mjs express-server.ts
build-express.mjs build-standalone.mjs build-release.mjs bootstrap.mjs start.mjs node-host.mjs
node-http.mjs Dockerfile schema-diagnostic.mjs operator-inspect.mjs operator-owner-credit.mjs
operator-lacaso-credit.mjs owner-funding.mjs winners.mjs callback-curl.mjs contract.test.mjs
contacts.test.mjs postgres.test.mjs official-http.test.mjs standalone.test.mjs schema-diagnostic.test.mjs
release/csa-wallet-standalone-r1.tsx release/standalone-pin.json release/official-app.mjs
release/express-server.mjs release/csa-wallet-r1.mjs release/pin.json
evidence/official-http-results.json evidence/postgres-results.json evidence/official-live.json evidence/official-release.json evidence/official-dashboard-live.json
evidence/dashboard-overview-qa.json evidence/local-atomic-qa.json evidence/atomic-browser-qa.json
evidence/atomic-production-live.json evidence/atomic-release.json'''.split()
for name in files:
    target = output / name
    target.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(root / name, target)
(output / 'README.md').write_text((root / 'OFFICIAL-GAMES.md').read_text() + '''
This archive contains the runnable official wallet and its focused tests. Start its
disposable test database with `docker compose -f compose.test.yml up -d --wait`, then
Create the additional disposable test databases with:
`docker compose -f compose.test.yml exec postgres createdb -U postgres owner_credit_qa`
and `docker compose -f compose.test.yml exec postgres createdb -U postgres lacaso_credit_qa`.
Then `npm ci && npm run build && npm run typecheck && npm test`. The local-engine and
overview suites create their own additional test databases on this local server. Stop it with
`docker compose -f compose.test.yml down`. Existing production applies migration.sql and additive local-schema.sql.
''')
(output / 'compose.test.yml').write_text('''services:
  postgres:
    image: postgres:16-alpine
    environment:
      POSTGRES_PASSWORD: csa-local-test-only
      POSTGRES_DB: csa_qa
    ports:
      - "127.0.0.1:55432:5432"
    tmpfs:
      - /var/lib/postgresql/data
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U postgres -d csa_qa"]
      interval: 2s
      timeout: 2s
      retries: 20
''')
files += ['README.md', 'compose.test.yml']
for name in files:
    if (output / name).stat().st_size > 2_000_000:
        raise RuntimeError('Unexpectedly large distribution file')
manifest = [{'file': name, 'sha256': hashlib.sha256((output / name).read_bytes()).hexdigest()}
            for name in sorted(files)]
(output / 'SHA256SUMS.json').write_text(json.dumps(manifest, indent=2) + '\n')
files.append('SHA256SUMS.json')
archive = output.with_suffix('.zip')
with zipfile.ZipFile(archive, 'w', zipfile.ZIP_DEFLATED) as bundle:
    for name in sorted(files):
        bundle.write(output / name, output.name + '/' + name)
print(json.dumps({'artifact': str(archive), 'files': len(files), 'bytes': archive.stat().st_size}))
