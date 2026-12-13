import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {resolve,join,dirname} from 'node:path';
import {createHash} from 'node:crypto';
const baseline=process.env.SUPERWIN_AGENT_BASELINE_DIR,output=process.argv[2];
if(!baseline||!output||resolve(baseline)===resolve(output))throw Error('SEPARATE_ACTIVE109_BASELINE_REQUIRED');
const before=JSON.parse(await readFile(new URL('../public-identity-owner-20261212/baseline-hashes.json',import.meta.url)))['superwin-agent'];
const sha=b=>createHash('sha256').update(b).digest('hex'),modules={};
for(const[name,digest]of Object.entries(before)){
 const bytes=await readFile(join(baseline,name));if(sha(bytes)!==digest)throw Error('ACTIVE109_BASELINE_DRIFT:'+name);modules[name]=bytes;
}
const replacements=['agent-workspace/ui.mjs','agent-workspace/wrapper.mjs','agent-workspace/permissions-live-helpers.mjs','agent-workspace/agent-creation-ui.mjs','agent-creation-20261213/agent-entry.mjs','agent-creation-20261213/boundary.mjs'];
for(const name of replacements)modules[name]=await readFile(new URL('../'+name,import.meta.url));
for(const[name,bytes]of Object.entries(modules)){const target=join(output,name);await mkdir(dirname(target),{recursive:true});await writeFile(target,bytes,{flag:'wx'});}
const manifest={baselineVersion:'d2318f1b-09f1-4c26-a183-a5575cd16970',main_module:'agent-creation-20261213/agent-entry.mjs',moduleCount:Object.keys(modules).length,modules:Object.fromEntries(Object.entries(modules).map(([n,b])=>[n,sha(b)])),changed:replacements};
await writeFile(join(output,'manifest.json'),JSON.stringify(manifest,null,2)+'\n');console.log(JSON.stringify({modules:manifest.moduleCount,retained:Object.keys(before).length-3,main:manifest.main_module}));
