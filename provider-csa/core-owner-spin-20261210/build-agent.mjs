import{readFile,writeFile,mkdir,copyFile}from'node:fs/promises';import{resolve,join,dirname}from'node:path';import{fileURLToPath}from'node:url';import{createHash}from'node:crypto';
const here=dirname(fileURLToPath(import.meta.url)),provider=resolve(here,'..'),baseline=process.env.SUPERWIN_AGENT_BASELINE_DIR,output=process.env.SUPERWIN_AGENT_OUTPUT_DIR;
if(!baseline||!output||resolve(baseline)===resolve(output))throw Error('SEPARATE_VERIFIED_AGENT_BASELINE_AND_OUTPUT_REQUIRED');
const manifest=JSON.parse(await readFile(join(here,'agent103-manifest.json'),'utf8'));
for(const row of manifest){const b=await readFile(join(baseline,row.name));if(createHash('sha256').update(b).digest('hex')!==row.sha256)throw Error('AGENT_BASELINE_DRIFT:'+row.name);await mkdir(dirname(join(output,row.name)),{recursive:true});await writeFile(join(output,row.name),b);}
const replacements=['agent-workspace/ui.mjs','agent-workspace/style.mjs','agent-workspace/owner-controls.mjs','agent-workspace/owner-controls-style.mjs','agent-workspace/account-presentation-helpers.mjs','agent-workspace/payment-filter-helpers.mjs','agent-workspace/login-presentation-helpers.mjs','agent-workspace/login-presentation-style.mjs'];
for(const name of replacements)await copyFile(join(provider,name),join(output,name));
for(const name of['agent-entry.mjs','agent-boundary.mjs']){await mkdir(join(output,'core-owner'),{recursive:true});await copyFile(join(here,name),join(output,'core-owner',name));}
const names=[...new Set([...manifest.map(r=>r.name),...replacements,'core-owner/agent-entry.mjs','core-owner/agent-boundary.mjs'])],result=[];
for(const name of names){const b=await readFile(join(output,name));const sha256=createHash('sha256').update(b).digest('hex');result.push({name,bytes:b.length,sha256,retained:manifest.some(r=>r.name===name&&r.sha256===sha256)});}
const release={mainModule:'core-owner/agent-entry.mjs',baselineVersion:'e74a8e1e-312c-47bf-af6b-f668dbe2836c',modules:result,retainedModules:result.filter(r=>r.retained).length};
await writeFile(join(here,'agent-release-manifest.json'),JSON.stringify(release,null,2)+'\n');console.log(JSON.stringify({modules:result.length,retainedModules:release.retainedModules,mainModule:release.mainModule}));
