import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const sha=value=>createHash('sha256').update(value).digest('hex');
const args=process.argv.slice(2),value=name=>{const index=args.indexOf(name);if(index<0||!args[index+1]||args[index+1].startsWith('--'))throw Error('Missing '+name);return args[index+1];};
const current=value('--current'),expected=value('--expected-current-sha256'),artifactUrl=value('--artifact-url'),
  artifactBytes=Number(value('--artifact-bytes')),artifactSha=value('--artifact-sha256'),out=value('--out');
const url=new URL(artifactUrl),parts=url.pathname.split('/').slice(1);
if(url.href!==artifactUrl||url.protocol!=='https:'||url.hostname!=='raw.githubusercontent.com'||url.port||url.username||url.password||url.search||url.hash||
  parts[0]!=='lacasoadmine-star'||parts[1]!=='https-github.com-new'||!/^[a-f0-9]{40}$/.test(parts[2]??'')||parts.slice(3).some(p=>!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(p)))throw Error('Exact immutable repository artifact URL required.');
if(!Number.isSafeInteger(artifactBytes)||artifactBytes<1||artifactBytes>8*1024*1024||!/^[a-f0-9]{64}$/.test(artifactSha)||!/^[a-f0-9]{64}$/.test(expected))throw Error('Invalid artifact or current-source integrity pin.');
const source=await readFile(current,'utf8');if(sha(source)!==expected)throw Error('Current outer wrapper source changed.');
if(source.includes('M40_REBUILD_PINNED_PUBLIC_HOST'))throw Error('M40 wrapper already attached.');
const enabled=args.includes('--enabled'),gambleEnabled=args.includes('--gamble-enabled');if(gambleEnabled&&!enabled)throw Error('Gamble requires M40 release enablement.');
const anchor="await mkdir(new URL('./native72-batch01/',import.meta.url),{recursive:true,mode:0o700});";
if(source.split(anchor).length!==2||!source.includes('async function fetchM20PublicArtifact('))throw Error('Current immutable artifact-loader seam changed.');
const injection=`// M40_REBUILD_PINNED_PUBLIC_HOST: one new identity; retain the complete current archive and unrelated modules.
const m40Artifact=JSON.parse(await fetchM20PublicArtifact(${JSON.stringify(artifactUrl)},${artifactBytes},${JSON.stringify(artifactSha)},15000));
if(m40Artifact.schema!=='superwin/m40-public-host/v1'||m40Artifact.gameId!=='ssg72_multi_hot_40_v1'||m40Artifact.includesPrivateRuntime!==false||m40Artifact.includesPrivateInputs!==false||m40Artifact.productionEnabledByArtifact!==false)throw Error('M40_PUBLIC_ARTIFACT_FORMAT');
if(typeof m40Artifact.transformSource!=='string'||createHash('sha256').update(m40Artifact.transformSource).digest('hex')!==m40Artifact.transformSha256)throw Error('M40_TRANSFORM_SOURCE_INTEGRITY');
const m40Runtime=files.find(file=>file.path==='native-slot-runtime.mjs');
if(!m40Runtime||Buffer.byteLength(m40Runtime.source)!==m40Artifact.expectedRuntime.bytes||createHash('sha256').update(m40Runtime.source).digest('hex')!==m40Artifact.expectedRuntime.sha256)throw Error('M40_CURRENT_RUNTIME_INTEGRITY');
const m40Transform=await import('data:text/javascript;base64,'+Buffer.from(m40Artifact.transformSource).toString('base64'));
const m40Output=m40Transform.transformM40ExistingHost({runtimeSource:m40Runtime.source,expectedSha256:m40Artifact.expectedRuntime.sha256,enabled:${enabled},gambleEnabled:${gambleEnabled}});
Object.assign(m40Runtime,{source:m40Output.runtimeSource,bytes:Buffer.byteLength(m40Output.runtimeSource),sha256:createHash('sha256').update(m40Output.runtimeSource).digest('hex')});
if(!Array.isArray(m40Artifact.files)||m40Artifact.files.length!==3)throw Error('M40_MODULE_SET_INVALID');
for(const file of m40Artifact.files){
 if(!/^native72-batch01\\/m40-rebuild-(reference|model|binding)\\.mjs$/.test(file.path)||files.some(prior=>prior.path===file.path)||Buffer.byteLength(file.source)!==file.bytes||createHash('sha256').update(file.source).digest('hex')!==file.sha256)throw Error('M40_MODULE_INTEGRITY');
 files.push(file);
}
`;
const output=source.replace(anchor,injection+'\n'+anchor);
await writeFile(out,output,{mode:0o600});
process.stdout.write(JSON.stringify({outputPath:out,inputSha256:expected,outputSha256:sha(output),enabled,gambleEnabled,executedRuntime:false,productionDeployed:false})+'\n');
