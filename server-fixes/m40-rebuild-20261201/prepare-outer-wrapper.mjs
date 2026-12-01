import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const sha=value=>createHash('sha256').update(value).digest('hex');

/** Atomic source-only addition BEFORE the retained writer/boot. Failure leaves
 * the exact original runtime object and every unrelated module untouched.
 * This function is serialized into the existing wrapper, which already has
 * createHash/Buffer and the bounded immutable artifact fetcher in scope.
 */
export async function applyM40AddonSafely({files,fetchArtifact,enabled=false,gambleEnabled=false,
  loadTransform=source=>import('data:text/javascript;base64,'+Buffer.from(source).toString('base64')),
  installFiles,onUnavailable}={}){
  let runtime,snapshot,undoInstallation;const added=[];
  const hash=value=>createHash('sha256').update(value).digest('hex');
  try{
    if(!Array.isArray(files)||typeof fetchArtifact!=='function'||typeof enabled!=='boolean'||typeof gambleEnabled!=='boolean'||gambleEnabled&&!enabled)throw Error('M40_ADDON_ARGUMENTS');
    runtime=files.find(file=>file.path==='native-slot-runtime.mjs');
    if(!runtime)throw Error('M40_CURRENT_RUNTIME_MISSING');
    snapshot={...runtime};
    const artifact=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await fetchArtifact()));
    if(artifact.schema!=='superwin/m40-public-host/v1'||artifact.gameId!=='ssg72_multi_hot_40_v1'||artifact.includesPrivateRuntime!==false||artifact.includesPrivateInputs!==false||artifact.productionEnabledByArtifact!==false)throw Error('M40_PUBLIC_ARTIFACT_FORMAT');
    if(typeof artifact.transformSource!=='string'||hash(artifact.transformSource)!==artifact.transformSha256)throw Error('M40_TRANSFORM_SOURCE_INTEGRITY');
    if(Buffer.byteLength(runtime.source)!==artifact.expectedRuntime?.bytes||hash(runtime.source)!==artifact.expectedRuntime?.sha256)throw Error('M40_CURRENT_RUNTIME_INTEGRITY');
    if(!Array.isArray(artifact.files)||artifact.files.length!==3)throw Error('M40_MODULE_SET_INVALID');
    const paths=new Set();
    for(const file of artifact.files){
      if(!/^native72-batch01\/m40-rebuild-(reference|model|binding)\.mjs$/.test(file.path)||paths.has(file.path)||files.some(prior=>prior.path===file.path)||typeof file.source!=='string'||Buffer.byteLength(file.source)!==file.bytes||hash(file.source)!==file.sha256)throw Error('M40_MODULE_INTEGRITY');
      paths.add(file.path);
    }
    const transform=await loadTransform(artifact.transformSource);
    if(typeof transform?.transformM40ExistingHost!=='function')throw Error('M40_TRANSFORM_API_INVALID');
    const output=transform.transformM40ExistingHost({runtimeSource:runtime.source,expectedSha256:artifact.expectedRuntime.sha256,enabled,gambleEnabled});
    if(typeof output?.runtimeSource!=='string'||Buffer.byteLength(output.runtimeSource)>8*1024*1024)throw Error('M40_TRANSFORM_OUTPUT_INVALID');
    const replacement={source:output.runtimeSource,bytes:Buffer.byteLength(output.runtimeSource),sha256:hash(output.runtimeSource)};
    // Production writes the three addon modules INSIDE this guarded phase.
    // The unchanged original writer then handles only its original files.
    if(installFiles){undoInstallation=await installFiles(artifact.files);if(typeof undoInstallation!=='function')throw Error('M40_ADDON_INSTALLER_INVALID');}
    Object.assign(runtime,replacement);
    if(!installFiles)for(const file of artifact.files){added.push(file);files.push(file);}
    return Object.freeze({attached:true,m40Enabled:enabled,gambleEnabled,legacyModulesRetained:true});
  }catch{
    // Remove only object references appended by this invocation, preserving
    // all prior files/order/identities, even similarly named preexisting files.
    if(Array.isArray(files))for(let i=files.length-1;i>=0;i--)if(added.includes(files[i]))files.splice(i,1);
    if(runtime&&snapshot)Object.assign(runtime,snapshot);
    try{await undoInstallation?.();}catch{}
    try{onUnavailable?.();}catch{}
    return Object.freeze({attached:false,m40Enabled:false,gambleEnabled:false,legacyRuntimeRetained:true});
  }
}

/** Only the three verified M40 files are written here. If any write/readback
 * fails, restore their prior bytes (or remove newly created addon files).
 */
export async function installM40AddonModules({files,baseUrl,fixtureIo}={}){
  const io=fixtureIo??await import('node:fs/promises'),snapshots=[];
  const restore=async()=>{for(const item of [...snapshots].reverse()){
    try{if(item.previous===null)await io.unlink(item.url);else await io.writeFile(item.url,item.previous,{mode:0o600});}catch{}
  }};
  try{
    await io.mkdir(new URL('./native72-batch01/',baseUrl),{recursive:true,mode:0o700});
    for(const file of files){
      if(!/^native72-batch01\/m40-rebuild-(reference|model|binding)\.mjs$/.test(file.path))throw Error('M40_INSTALL_PATH_INVALID');
      const url=new URL('./'+file.path,baseUrl);let previous;
      try{previous=await io.readFile(url);}catch(error){if(error.code!=='ENOENT')throw error;previous=null;}
      snapshots.push({url,previous});const bytes=Buffer.from(file.source,'utf8');
      await io.writeFile(url,bytes,{mode:0o600});const stored=await io.readFile(url);
      if(stored.length!==file.bytes||createHash('sha256').update(stored).digest('hex')!==file.sha256)throw Error('M40_MODULE_WRITE_INTEGRITY');
    }
    return restore;
  }catch(error){await restore();throw error;}
}

export async function prepareOuterWrapper(args){
  const value=name=>{const index=args.indexOf(name);if(index<0||!args[index+1]||args[index+1].startsWith('--'))throw Error('Missing '+name);return args[index+1];};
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
  const injection=`// M40_REBUILD_PINNED_PUBLIC_HOST: addon failures retain exact old runtime and continue original boot.
await (${applyM40AddonSafely.toString()})({files,
 fetchArtifact:()=>fetchM20PublicArtifact(${JSON.stringify(artifactUrl)},${artifactBytes},${JSON.stringify(artifactSha)},5000),
 enabled:${enabled},gambleEnabled:${gambleEnabled},
 installFiles:files=>(${installM40AddonModules.toString()})({files,baseUrl:import.meta.url}),
 onUnavailable:()=>console.warn(JSON.stringify({event:'m40_addon_unavailable',legacyBootRetained:true,m40Enabled:false}))
});
`;
  const output=source.replace(anchor,injection+'\n'+anchor);
  await writeFile(out,output,{mode:0o600});
  return {outputPath:out,inputSha256:expected,outputSha256:sha(output),enabled,gambleEnabled,
    addonFailureKeepsLegacyBoot:true,addonWritesIsolated:true,executedRuntime:false,productionDeployed:false};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  process.stdout.write(JSON.stringify(await prepareOuterWrapper(process.argv.slice(2)))+'\n');
}
