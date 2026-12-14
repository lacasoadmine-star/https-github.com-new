import {cp,mkdir,readdir,readFile,writeFile} from 'node:fs/promises';
import {resolve,relative,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const [baselineArg,hashesArg,outArg]=process.argv.slice(2);
if(!baselineArg||!hashesArg||!outArg)throw Error('USAGE: build.mjs LIVE_MODULE_DIRECTORY LIVE_HASH_JSON OUTPUT_DIRECTORY');
const baseline=resolve(baselineArg),out=resolve(outArg),expected=JSON.parse(await readFile(hashesArg,'utf8')).hashes;
if(out===baseline||out.startsWith(baseline+'/')||baseline.startsWith(out+'/'))throw Error('SEPARATE_OUTPUT_DIRECTORY_REQUIRED');
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const original={};
for(const name of Object.keys(expected).sort()){
 if(name.startsWith('/')||name.split('/').includes('..')||!name.endsWith('.mjs'))throw Error('INVALID_BASELINE_MODULE');
 const bytes=await readFile(resolve(baseline,name));if(digest(bytes)!==expected[name])throw Error('LIVE_BASELINE_MISMATCH: '+name);
 original[name]=digest(bytes);
}
await mkdir(out,{recursive:true});
await cp(baseline,out,{recursive:true});
const changes=['agent-workspace/ui.mjs','agent-workspace/wrapper.mjs','agent-workspace/owner-controls.mjs','management-finance-20261214/agent-entry.mjs','management-finance-20261214/boundary.mjs','management-finance-20261214/ui.mjs'];
for(const name of changes){await mkdir(dirname(resolve(out,name)),{recursive:true});await cp(resolve(root,name),resolve(out,name));}
const modules={};
for(const entry of await readdir(out,{recursive:true,withFileTypes:true})){if(entry.isFile()&&entry.name.endsWith('.mjs')){const path=resolve(entry.parentPath||entry.path,entry.name);modules[relative(out,path)]=digest(await readFile(path));}}
const manifest={main_module:'management-finance-20261214/agent-entry.mjs',original,modules,changed:changes,retained:Object.keys(original).filter(name=>modules[name]===original[name]).length,module_count:Object.keys(modules).length};
await writeFile(resolve(out,'release-manifest.json'),JSON.stringify(manifest,null,2)+'\n');
console.log(JSON.stringify({main_module:manifest.main_module,module_count:manifest.module_count,retained:manifest.retained,changed:manifest.changed}));
