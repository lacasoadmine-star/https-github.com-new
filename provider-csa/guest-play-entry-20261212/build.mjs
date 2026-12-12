import {readFile,writeFile,mkdir,copyFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {dirname,join,resolve} from 'node:path';
const [baseline,output]=process.argv.slice(2);
if(!baseline||!output)throw Error('Pass the verified active Provider 161 directory and an empty output directory');
const manifest=JSON.parse(await readFile(new URL('./baseline-manifest.json',import.meta.url)));
for(const [name,hash] of Object.entries(manifest.modules)){
 const bytes=await readFile(join(baseline,name));
 if(createHash('sha256').update(bytes).digest('hex')!==hash)throw Error('PROVIDER_BASELINE_DRIFT: '+name);
 const target=join(output,name);await mkdir(dirname(target),{recursive:true});await writeFile(target,bytes,{flag:'wx'});
}
for(const name of ['intent.mjs','wrapper.mjs','entry.mjs']){
 const target=join(output,'guest-play-entry-20261212',name);
 await mkdir(dirname(target),{recursive:true});await copyFile(new URL(name,import.meta.url),target);
}
console.log(JSON.stringify({retained:Object.keys(manifest.modules).length,added:3,
 mainModule:'guest-play-entry-20261212/entry.mjs',output:resolve(output)}));
