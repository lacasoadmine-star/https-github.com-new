// Produce only public M40 source + expected-current-runtime hash. The current
// runtime text, private archive/inputs, credentials and evidence are excluded.
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {MODEL,LAW_AUDIT} from './model.mjs';
const sha=value=>createHash('sha256').update(value).digest('hex');
const args=process.argv.slice(2);
if(args.length!==4||args[0]!=='--runtime'||args[2]!=='--out')throw Error('Usage: node build-public-host.mjs --runtime CURRENT_DECODED_HOST --out PUBLIC_ARTIFACT_JSON');
const here=path.dirname(fileURLToPath(import.meta.url)),runtime=await readFile(args[1],'utf8'),files=[];
for(const name of ['reference','model','binding']){
  const source=(await readFile(path.join(here,name+'.mjs'),'utf8')).replaceAll("'./reference.mjs'","'./m40-rebuild-reference.mjs'").replaceAll("'./model.mjs'","'./m40-rebuild-model.mjs'");
  files.push({path:`native72-batch01/m40-rebuild-${name}.mjs`,source,bytes:Buffer.byteLength(source),sha256:sha(source)});
}
const transformSource=await readFile(path.join(here,'runtime-transform.mjs'),'utf8');
const artifact={schema:'superwin/m40-public-host/v1',gameId:MODEL.id,mathSha256:MODEL.mathSha256,
  providerPrivateRngVerified:false,operatorLaw:LAW_AUDIT,
  expectedRuntime:{bytes:Buffer.byteLength(runtime),sha256:sha(runtime)},
  transformSource,transformSha256:sha(transformSource),files,
  includesPrivateRuntime:false,includesPrivateInputs:false,productionEnabledByArtifact:false};
await mkdir(path.dirname(path.resolve(args[3])),{recursive:true});
const output=JSON.stringify(artifact);await writeFile(args[3],output+'\n');
process.stdout.write(JSON.stringify({artifactPath:path.resolve(args[3]),bytes:Buffer.byteLength(output+'\n'),sha256:sha(output+'\n'),privateRuntimeIncluded:false})+'\n');
