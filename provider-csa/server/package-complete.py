"""Produce runnable source, edge adapters, complete file output and exact hashes."""
from pathlib import Path
import hashlib
import json
import re
import shutil
import subprocess
import zipfile

server = Path(__file__).resolve().parent
repo = server.parents[1]
artifacts = Path('/workspace/artifacts')
runtime = artifacts / 'nextwin-complete-runtime'
subprocess.run(['python', str(server / 'package-official.py'), str(runtime)], check=True)
output = artifacts / 'nextwin-complete'
target_server = output / 'provider-csa/server'
shutil.copytree(runtime, target_server, dirs_exist_ok=True)
extra = '''provider-csa/player-wrapper.mjs provider-csa/official-only.mjs provider-csa/wallet-backend.mjs
provider-csa/security/gate.mjs provider-csa/security/gate.test.mjs
provider-csa/owner-funding/agent-wrapper.mjs provider-csa/owner-funding/ui-patch.mjs
provider-csa/owner-funding/overview-ui-patch.mjs provider-csa/owner-funding/agent-wrapper.test.mjs
provider-csa/owner-funding/overview-ui-patch.test.mjs provider-csa/owner-funding/ui-patch.test.mjs
provider-csa/deployment/primary-wallet-wrapper.mjs provider-csa/deployment/primary-atomic-wrapper.mjs
provider-csa/deployment/primary-atomic-pin.json provider-csa/deployment/build-atomic.mjs
provider-csa/deployment/multipart.mjs provider-csa/deployment/official-routing.test.mjs
provider-csa/qa/atomic-dashboard-browser.mjs provider-csa/qa/atomic-production-read.mjs
provider-csa/server/package-official.py provider-csa/server/package-complete.py
provider-csa/server/cloudflare-entry.mjs'''.split()
# Preserve every changed/created technical file, including optional build adapters
# and tests. Operational conversation notes are not application source.
changed = subprocess.check_output(['git', 'diff', '--name-only', '39a2c94', '--', 'provider-csa'], cwd=repo, text=True).splitlines()
untracked = subprocess.check_output(['git', 'ls-files', '--others', '--exclude-standard', 'provider-csa'], cwd=repo, text=True).splitlines()
for name in sorted(set(extra + changed + untracked)):
    source = repo / name
    if not source.is_file() or 'node_modules' in source.parts or source.suffix in {'.pem', '.key'}:
        continue
    if '.private.' in source.name or source.name == '.env':
        raise RuntimeError('Private input is not a distributable: ' + name)
    destination = output / name
    destination.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(source, destination)

# Remove an obsolete, unrelated legacy-injection helper from earlier local builds.
obsolete = target_server / 'runtime-transform.mjs'
if obsolete.exists():
    obsolete.unlink()

(output / 'README.md').write_text('''# Complete Nextwin source

Run `cd provider-csa/server && npm ci && npm run build && npm run typecheck`.
Configure an untracked `.env` using `.env.example`, retaining the original account,
PostgreSQL and provider configuration. Start with `node --env-file=.env server.js`.
Existing production uses additive migration.sql and local-schema.sql; a fresh
installation uses schema.sql. No file seeds money or replaces existing accounts.

Read ATOMIC-IMPLEMENTATION.md and DEPLOYMENT.md for exact contracts, authentication,
callback aliases, local policy, confirmed-cash withdrawal closure, source SHAs and
verification limits. `/operations` uses real API requests. No secrets are included.
The original Player/Agent adapters and immutable release module hashes are included.
The browser QA additionally uses this Cloud workspace's installed Playwright/Chrome
and retained public native React renderer fixture; backend/curl tests do not need them.

FULL-CODE.md contains every technical file in full, without shortened snippets.
SHA256SUMS.json records the bytes of each file. Production paid native gameplay and
actual cash delivery are explicitly not claimed by the isolated fixtures.
''')
files = sorted(p for p in output.rglob('*') if p.is_file() and p.name not in {'FULL-CODE.md', 'SHA256SUMS.json'})
full = ['# Complete files\n\nEvery file below is printed in full. Environment values are examples; actual secrets are excluded.\n']
for p in files:
    content = p.read_text()
    name = str(p.relative_to(output))
    fence = '`' * max(4, 1 + max([len(m.group()) for m in re.finditer(r'`+', content)] or [0]))
    lang = {'.mjs': 'javascript', '.js': 'javascript', '.ts': 'typescript', '.tsx': 'typescript', '.sql': 'sql', '.html': 'html', '.json': 'json', '.py': 'python', '.sh': 'bash', '.md': 'markdown'}.get(p.suffix, 'text')
    full.append('\n## ' + name + '\n\n' + fence + lang + '\n' + content + ('' if content.endswith('\n') else '\n') + fence + '\n')
(output / 'FULL-CODE.md').write_text(''.join(full))
files.append(output / 'FULL-CODE.md')
manifest = [{'file': str(p.relative_to(output)), 'bytes': p.stat().st_size, 'sha256': hashlib.sha256(p.read_bytes()).hexdigest()} for p in sorted(files)]
(output / 'SHA256SUMS.json').write_text(json.dumps(manifest, indent=2) + '\n')
archive = artifacts / 'nextwin-complete.zip'
with zipfile.ZipFile(archive, 'w', zipfile.ZIP_DEFLATED) as bundle:
    for p in sorted(output.rglob('*')):
        if p.is_file():
            bundle.write(p, 'nextwin-complete/' + str(p.relative_to(output)))
print(json.dumps({'artifact': str(archive), 'files': len(manifest) + 1, 'bytes': archive.stat().st_size, 'fullCodeBytes': (output / 'FULL-CODE.md').stat().st_size}))
