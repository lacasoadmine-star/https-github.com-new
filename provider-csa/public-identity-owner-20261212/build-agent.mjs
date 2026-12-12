import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {join,dirname,resolve} from 'node:path';
import {createHash} from 'node:crypto';
const baseline=process.env.SUPERWIN_AGENT_BASELINE_DIR,output=process.argv[2],here=new URL('./',import.meta.url);
if(!baseline||!output||resolve(baseline)===resolve(output))throw Error('Separate verified active109 baseline and output required');
const before=JSON.parse(await readFile(new URL('baseline-hashes.json',here),'utf8'))['superwin-agent'];
const modules={},sha=s=>createHash('sha256').update(s).digest('hex');
for(const[n,h]of Object.entries(before)){const b=await readFile(join(baseline,n));if(sha(b)!==h)throw Error('ACTIVE109_BASELINE_DRIFT:'+n);modules[n]=b;}
modules['owner-funding/ui-patch.mjs']=await readFile(new URL('../owner-funding/ui-patch.mjs',here));
for(const n of ['agent-entry.mjs','private-agent.mjs'])modules['public-identity-owner-20261212/'+n]=await readFile(new URL(n,here));
for(const[n,b]of Object.entries(modules)){const p=join(output,n);await mkdir(dirname(p),{recursive:true});await writeFile(p,b,{flag:'wx'});}
const receipt={main_module:'public-identity-owner-20261212/agent-entry.mjs',moduleCount:49,retained:46,baselineVersion:'d2318f1b-09f1-4c26-a183-a5575cd16970',modules:Object.fromEntries(Object.entries(modules).map(([n,b])=>[n,sha(b)]))};
await writeFile(join(output,'manifest.json'),JSON.stringify(receipt,null,2)+'\n');console.log(JSON.stringify(receipt));
