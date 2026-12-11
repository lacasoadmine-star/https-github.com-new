import{readFile,writeFile,mkdir}from'node:fs/promises';import{resolve,join,dirname}from'node:path';import{fileURLToPath}from'node:url';import{createHash}from'node:crypto';
const here=dirname(fileURLToPath(import.meta.url)),provider=resolve(here,'..'),baseline=process.env.SUPERWIN_AGENT_BASELINE_DIR,output=process.env.SUPERWIN_AGENT_OUTPUT_DIR;
if(!baseline||!output||resolve(baseline)===resolve(output))throw Error('SEPARATE_VERIFIED_BASELINE_AND_OUTPUT_REQUIRED');
const manifest=JSON.parse(await readFile(join(provider,'core-owner-spin-20261210/agent-release-manifest.json'),'utf8')).modules;
const sha=b=>createHash('sha256').update(b).digest('hex');
for(const row of manifest){const b=await readFile(join(baseline,row.name));if(sha(b)!==row.sha256)throw Error('ACTIVE104_BASELINE_DRIFT:'+row.name);await mkdir(dirname(join(output,row.name)),{recursive:true});await writeFile(join(output,row.name),b);}
const replacements=['agent-workspace/ui.mjs','agent-workspace/style.mjs','agent-workspace/owner-controls.mjs','agent-workspace/owner-controls-style.mjs','agent-workspace/account-presentation-helpers.mjs','agent-workspace/payment-filter-helpers.mjs',...['agent-entry.mjs','boundary.mjs','ui.mjs','style.mjs'].map(n=>'owner-management-20261211/'+n)];
for(const name of replacements){await mkdir(dirname(join(output,name)),{recursive:true});await writeFile(join(output,name),await readFile(join(provider,name)));}
await writeFile(join(output,'core-owner/agent-boundary.mjs'),await readFile(join(provider,'core-owner-spin-20261210/agent-boundary.mjs')));
const modules=[];for(const name of new Set([...manifest.map(r=>r.name),...replacements])){const b=await readFile(join(output,name));modules.push({name,bytes:b.length,sha256:sha(b),retained:manifest.some(r=>r.name===name&&r.sha256===sha(b))});}
const result={mainModule:'owner-management-20261211/agent-entry.mjs',baselineVersion:'43e3d64a-1f22-430a-84ad-208cb8ca06a1',modules,retainedModules:modules.filter(r=>r.retained).length};await writeFile(join(here,'agent-manifest.json'),JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify({modules:modules.length,retained:result.retainedModules,main:result.mainModule}));
