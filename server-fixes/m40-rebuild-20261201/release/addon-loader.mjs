import {createHash} from 'node:crypto';

/** Atomic source-only addition BEFORE the retained writer/boot. Failure leaves
 * the exact original runtime object and every unrelated module untouched.
 * Public helper only: no CLI, private archive, credentials or server boot.
 */
export async function applyM40AddonSafely({files,fetchArtifact,enabled=false,gambleEnabled=false,
  loadTransform=source=>import('data:text/javascript;base64,'+Buffer.from(source).toString('base64')),
  installFiles,onUnavailable}={}){
  let runtime,snapshot,undoInstallation,beforeRuntimeSha256=null,fetchDurationMs=0;const added=[],startedAt=Date.now();
  const hash=value=>createHash('sha256').update(value).digest('hex');
  try{
    if(!Array.isArray(files)||typeof fetchArtifact!=='function'||typeof enabled!=='boolean'||typeof gambleEnabled!=='boolean'||gambleEnabled&&!enabled)throw Error('M40_ADDON_ARGUMENTS');
    runtime=files.find(file=>file.path==='native-slot-runtime.mjs');
    if(!runtime)throw Error('M40_CURRENT_RUNTIME_MISSING');
    snapshot={...runtime};beforeRuntimeSha256=hash(runtime.source);
    let fetched;const fetchStartedAt=Date.now();
    try{fetched=await fetchArtifact();}finally{fetchDurationMs=Date.now()-fetchStartedAt;}
    const artifact=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(fetched));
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
    return Object.freeze({attached:true,m40Enabled:enabled,gambleEnabled,legacyModulesRetained:true,code:'M40_ADDON_ATTACHED',durationMs:Date.now()-startedAt,fetchDurationMs,beforeRuntimeSha256});
  }catch(error){
    // Remove only object references appended by this invocation, preserving
    // all prior files/order/identities, even similarly named preexisting files.
    if(Array.isArray(files))for(let i=files.length-1;i>=0;i--)if(added.includes(files[i]))files.splice(i,1);
    if(runtime&&snapshot)Object.assign(runtime,snapshot);
    try{await undoInstallation?.();}catch{}
    try{onUnavailable?.();}catch{}
    const candidate=String(error?.code??error?.message??''),code=/^(?:M40_[A-Z0-9_]{1,64}|M20_TRANSPORT_[A-Z0-9_]{1,64})$/.test(candidate)?candidate:'M40_ADDON_FAILURE';
    return Object.freeze({attached:false,m40Enabled:false,gambleEnabled:false,legacyRuntimeRetained:true,code,durationMs:Date.now()-startedAt,fetchDurationMs,beforeRuntimeSha256});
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

