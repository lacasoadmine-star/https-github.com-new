import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {join,dirname} from 'node:path';
import {patchBackNavigationModule} from './edge/back-continuity.mjs';

const output=process.argv[2];
if(!output)throw Error('EXPLICIT_EMPTY_PROVIDER_OUTPUT_REQUIRED');
const root=new URL('./',import.meta.url),baseline=JSON.parse(await readFile(new URL('baseline/manifest.json',root),'utf8'));
const packed=await readFile(new URL('baseline/provider162.modules.json.gz.b64',root),'utf8');
const modules=JSON.parse(gunzipSync(Buffer.from(packed.trim(),'base64')).toString('utf8'));
const sha=value=>createHash('sha256').update(value).digest('hex');
if(Object.keys(modules).length!==45)throw Error('PROVIDER_MODULE_SET_CHANGED');
for(const[name,expected]of Object.entries(baseline.modules))if(sha(modules[name])!==expected)throw Error('PROVIDER_BASELINE_DRIFT:'+name);
modules['assets.mjs']=patchBackNavigationModule(modules['assets.mjs']);
for(const name of ['worker.mjs','scoped-receipt.mjs','play-shell.mjs'])modules[name]=await readFile(new URL('edge/'+name,root),'utf8');
for(const[name,source]of Object.entries(modules)){
 if(name.startsWith('/')||name.split('/').includes('..'))throw Error('UNSAFE_MODULE_PATH');
 const path=join(output,name);await mkdir(dirname(path),{recursive:true});await writeFile(path,source,{flag:'wx'});
}
console.log(JSON.stringify({modules:45,main:'guest-play-entry-20261212/entry.mjs',hashes:Object.fromEntries(Object.entries(modules).map(([name,source])=>[name,sha(source)]))}));
