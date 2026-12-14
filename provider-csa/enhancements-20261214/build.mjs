import{readFile,writeFile,mkdir}from'node:fs/promises';import{resolve,join,dirname}from'node:path';import{createHash}from'node:crypto';
const root=dirname(new URL(import.meta.url).pathname),output=resolve(process.argv[2]||'');if(!process.argv[2])throw Error('BUILD_OUTPUT_REQUIRED');
const names=['superwin-agent','superwin-studio-provider','superwin-seo-edge','superwin-telegram-support','nextwin-support-assistant'],sha=b=>createHash('sha256').update(b).digest('hex');
const base=process.env.SW_FINANCE_BASELINE_DIR;if(!base)throw Error('SW_FINANCE_BASELINE_DIR_REQUIRED');
const expected=JSON.parse(await readFile(join(root,'baseline-hashes.json'),'utf8')),snapshots={};
for(const name of names){const walk=async path=>{const out={};for(const e of await(await import('node:fs/promises')).readdir(join(base,name,path),{withFileTypes:true})){const rel=join(path,e.name);if(e.isDirectory())Object.assign(out,await walk(rel));else if(e.name.endsWith('.mjs'))out[rel]=(await readFile(join(base,name,rel))).toString();}return out;};snapshots[name]=await walk('');for(const[n,digest]of Object.entries(expected[name]))if(sha(snapshots[name][n]||'')!==digest)throw Error('BASELINE_DRIFT: '+name+'/'+n);}
const plans={
 'superwin-agent':{main:'enhancements-20261214/agent-entry.mjs',replace:['agent-workspace/ui.mjs','agent-workspace/wrapper.mjs','agent-workspace/owner-controls.mjs','agent-workspace/account-presentation-helpers.mjs','owner-management-20261211/ui.mjs','management-finance-20261214/boundary.mjs','management-finance-20261214/ui.mjs','enhancements-20261214/ui.mjs','enhancements-20261214/agent-entry.mjs','enhancements-20261214/boundary.mjs']},
 'superwin-studio-provider':{main:'enhancements-20261214/provider-entry.mjs',replace:['enhancements-20261214/provider-entry.mjs','enhancements-20261214/boundary.mjs'],alias:{'deposit-ui-patch.mjs':'enhancements-20261214/deposit-ui-patch.mjs'}},
 'superwin-seo-edge':{main:'worker.mjs',replace:[],alias:{'worker.mjs':'enhancements-20261214/seo-worker.mjs'}},
 'superwin-telegram-support':{main:'enhancements-20261214/telegram-entry.mjs',replace:['enhancements-20261214/telegram-entry.mjs','enhancements-20261214/telegram-promotions.mjs']},
 'nextwin-support-assistant':{main:'enhancements-20261214/assistant-entry.mjs',replace:['enhancements-20261214/assistant-entry.mjs','enhancements-20261214/promotion-image.mjs']}
};
const manifest={created:'2026-12-14',workers:{}};
for(const[name,plan]of Object.entries(plans)){
 const modules={...snapshots[name]},original=Object.fromEntries(Object.entries(modules).map(([n,b])=>[n,sha(b)]));
 for(const file of plan.replace)modules[file]=await readFile(join(root,'..',file),'utf8');
 for(const[target,file]of Object.entries(plan.alias||{}))modules[target]=await readFile(join(root,'..',file),'utf8');
 // Correct only the unverified promotional claim; existing support model and round jobs remain byte-for-byte.
 if(name==='nextwin-support-assistant')modules['worker.mjs']=modules['worker.mjs'].replace('5% daily cashback applies to eligible verified net losses after reconciliation. See Cashback in the menu for terms. ','');
 const changed=Object.entries(modules).filter(([n,b])=>original[n]!==sha(b)).map(([n])=>n),retained=Object.keys(original).filter(n=>!changed.includes(n));
 for(const[n,b]of Object.entries(modules)){const p=join(output,name,n);await mkdir(dirname(p),{recursive:true});await writeFile(p,b);}
 const info={main_module:plan.main,moduleCount:Object.keys(modules).length,changed,retained:retained.length,original,modules:Object.fromEntries(Object.entries(modules).map(([n,b])=>[n,sha(b)]))};manifest.workers[name]=info;await writeFile(join(output,name,'manifest.json'),JSON.stringify(info,null,2)+'\n');
}
await writeFile(join(root,'release-manifest.json'),JSON.stringify(manifest,null,2)+'\n');console.log(JSON.stringify(Object.fromEntries(Object.entries(manifest.workers).map(([n,x])=>[n,{modules:x.moduleCount,retained:x.retained,changed:x.changed}]))));
