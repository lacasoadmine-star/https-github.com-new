import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {transformM40ExistingHost} from './runtime-transform.mjs';
const sha=value=>createHash('sha256').update(value).digest('hex');
const here=path.dirname(fileURLToPath(import.meta.url));
const args=process.argv.slice(2);
if(args.length!==4||args[0]!=='--runtime'||args[2]!=='--out')throw Error('Usage: node build-local-candidate.mjs --runtime CURRENT_DECODED_HOST --out LOCAL_PRIVATE_DIRECTORY');
const runtime=await readFile(args[1],'utf8'),output=path.resolve(args[3]);
await mkdir(path.join(output,'native72-batch01'),{recursive:true,mode:0o700});
const candidate=transformM40ExistingHost({runtimeSource:runtime,expectedSha256:sha(runtime),enabled:false,gambleEnabled:false});
const files=[{path:'native-slot-runtime.mjs',source:candidate.runtimeSource}];
for(const name of ['reference','model','binding']){
  let source=await readFile(path.join(here,name+'.mjs'),'utf8');
  source=source.replaceAll("'./reference.mjs'","'./m40-rebuild-reference.mjs'").replaceAll("'./model.mjs'","'./m40-rebuild-model.mjs'");
  files.push({path:`native72-batch01/m40-rebuild-${name}.mjs`,source});
}
for(const file of files)await writeFile(path.join(output,file.path),file.source,{mode:0o600});
const manifest={...candidate.report,localOnly:true,productionBootExecuted:false,privateInputsCopied:false,
  note:'Source-only candidate. Preserve the complete current outer archive and every unrelated module; no deployment is performed.',
  files:files.map(({path,source})=>({path,bytes:Buffer.byteLength(source),sha256:sha(source)}))};
await writeFile(path.join(output,'m40-candidate-manifest.json'),JSON.stringify(manifest,null,2)+'\n',{mode:0o600});
process.stdout.write(JSON.stringify({candidateDirectory:output,enabled:false,files:manifest.files.map(file=>file.path),executedRuntime:false})+'\n');
