import {createHash} from 'node:crypto';
import {readFileSync, writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {AGENT_SCRIPT, installAgentAssetCache} from './agent-dashboard-cache-20261225.mjs';

export const BASELINE_ENTRY_SHA256 = '2a3daa3dfe231e7215937a26885b7bf92fbaaf7098b961c534673a1bde2481e6';
export function applyAgentCache(source, expectedHash = BASELINE_ENTRY_SHA256) {
  if (createHash('sha256').update(source).digest('hex') !== expectedHash) throw Error('Active Agent source changed; review it again.');
  const anchor = 'export default installRounds(';
  if (source.split(anchor).length !== 2) throw Error('Unexpected Agent entry export.');
  const helper = '\nconst AGENT_SCRIPT = Object.freeze(' + JSON.stringify(AGENT_SCRIPT) + ');\n' + installAgentAssetCache.toString();
  return source.replace(anchor, 'const superwinAgentPresentation = installRounds(') + helper + '\nexport default installAgentAssetCache(superwinAgentPresentation);\n';
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [input, output] = process.argv.slice(2);
  if (!input || !output || input === output) throw Error('Use distinct input and output paths.');
  writeFileSync(output, applyAgentCache(readFileSync(input, 'utf8')), {flag: 'wx'});
}
