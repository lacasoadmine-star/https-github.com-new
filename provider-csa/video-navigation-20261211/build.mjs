import {readFile,writeFile,mkdir,copyFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {dirname,join,resolve} from 'node:path';
const [baseline,output]=process.argv.slice(2);
if(!baseline||!output)throw Error('Pass the verified active Provider baseline and an empty output directory');
const manifest=JSON.parse(await readFile(new URL('baseline-manifest.json',import.meta.url)));
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
await mkdir(output,{recursive:true});
for(const [name,hash] of Object.entries(manifest.modules)){
 const bytes=await readFile(join(baseline,name));if(sha(bytes)!==hash)throw Error('PROVIDER_BASELINE_DRIFT: '+name);
 await mkdir(dirname(join(output,name)),{recursive:true});await writeFile(join(output,name),bytes,{flag:'wx'});
}
for(const name of ['client.mjs','wrapper.mjs','entry.mjs']){
 const target=join(output,'video-navigation-20261211',name);await mkdir(dirname(target),{recursive:true});await copyFile(new URL(name,import.meta.url),target);
}
console.log(JSON.stringify({retained:Object.keys(manifest.modules).length,added:3,mainModule:'video-navigation-20261211/entry.mjs',output:resolve(output)}));
