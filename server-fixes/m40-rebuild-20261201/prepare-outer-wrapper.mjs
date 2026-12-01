import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const sha=value=>createHash('sha256').update(value).digest('hex');

export {applyM40AddonSafely,installM40AddonModules} from './release/addon-loader.mjs';

export async function attachM40FromPublicLoader({files,fetchLoader,fetchArtifact,enabled=false,gambleEnabled=false,baseUrl,loadModule=bytes=>import('data:text/javascript;base64,'+Buffer.from(bytes).toString('base64'))}={}){
 const started=Date.now();let beforeRuntimeSha256=null,loaderFetchDurationMs=0;
 try{
  const runtime=files.find(f=>f.path==='native-slot-runtime.mjs');
  if(runtime)beforeRuntimeSha256=createHash('sha256').update(runtime.source).digest('hex');
  let bytes;const fetchedAt=Date.now();try{bytes=await fetchLoader();}finally{loaderFetchDurationMs=Date.now()-fetchedAt;}
  const m=await loadModule(bytes);
  if(typeof m.applyM40AddonSafely!=='function'||typeof m.installM40AddonModules!=='function')throw Error('M40_LOADER_API_INVALID');
  const result=await m.applyM40AddonSafely({files,fetchArtifact,enabled,gambleEnabled,installFiles:files=>m.installM40AddonModules({files,baseUrl})});
  return {...result,durationMs:Date.now()-started,loaderFetchDurationMs};
 }catch(error){
  const c=String(error?.code??error?.message??''),code=/^(?:M40_[A-Z0-9_]{1,64}|M20_TRANSPORT_[A-Z0-9_]{1,64})$/.test(c)?c:'M40_ADDON_FAILURE';
  return {attached:false,m40Enabled:false,gambleEnabled:false,legacyRuntimeRetained:true,code,durationMs:Date.now()-started,fetchDurationMs:0,loaderFetchDurationMs,beforeRuntimeSha256};
 }
}

export async function prepareOuterWrapper(args){
  const value=name=>{const index=args.indexOf(name);if(index<0||!args[index+1]||args[index+1].startsWith('--'))throw Error('Missing '+name);return args[index+1];};
  const current=value('--current'),expected=value('--expected-current-sha256'),artifactUrl=value('--artifact-url'),
    artifactBytes=Number(value('--artifact-bytes')),artifactSha=value('--artifact-sha256'),loaderUrl=value('--loader-url'),
    loaderBytes=Number(value('--loader-bytes')),loaderSha=value('--loader-sha256'),out=value('--out');
  const validate=(address,bytes,digest)=>{
    const url=new URL(address),parts=url.pathname.split('/').slice(1);
    if(url.href!==address||url.protocol!=='https:'||url.hostname!=='raw.githubusercontent.com'||url.port||url.username||url.password||url.search||url.hash||parts.length<4||
      parts[0]!=='lacasoadmine-star'||parts[1]!=='https-github.com-new'||!/^[a-f0-9]{40}$/.test(parts[2]??'')||parts.slice(3).some(p=>!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(p)))throw Error('Exact immutable repository artifact URL required.');
    if(!Number.isSafeInteger(bytes)||bytes<1||bytes>8*1024*1024||!/^[a-f0-9]{64}$/.test(digest))throw Error('Invalid artifact integrity pin.');
  };
  validate(artifactUrl,artifactBytes,artifactSha);validate(loaderUrl,loaderBytes,loaderSha);
  if(!/^[a-f0-9]{64}$/.test(expected))throw Error('Invalid current-source integrity pin.');
  const source=await readFile(current,'utf8');if(sha(source)!==expected)throw Error('Current outer wrapper source changed.');
  if(source.includes('M40_REBUILD_PINNED_PUBLIC_HOST'))throw Error('M40 wrapper already attached.');
  const enabled=args.includes('--enabled'),gambleEnabled=args.includes('--gamble-enabled');if(gambleEnabled&&!enabled)throw Error('Gamble requires M40 release enablement.');
  const anchor="await mkdir(new URL('./native72-batch01/',import.meta.url),{recursive:true,mode:0o700});";
  if(source.split(anchor).length!==2||!source.includes('async function fetchM20PublicArtifact('))throw Error('Current immutable artifact-loader seam changed.');
  const injection=`// M40_REBUILD_PINNED_PUBLIC_HOST: addon failures retain exact old runtime and continue original boot.
const m40BootstrapResult=await (${attachM40FromPublicLoader.toString()})({files,baseUrl:import.meta.url,
 fetchLoader:()=>fetchM20PublicArtifact(${JSON.stringify(loaderUrl)},${loaderBytes},${JSON.stringify(loaderSha)},5000),
 fetchArtifact:()=>fetchM20PublicArtifact(${JSON.stringify(artifactUrl)},${artifactBytes},${JSON.stringify(artifactSha)},5000),
 enabled:${enabled},gambleEnabled:${gambleEnabled}
});
`;
  const postAnchor="console.info('ZPLAY_M20_R7_BOOTSTRAP_APPLIED_20261123');";
  if(source.split(postAnchor).length!==2)throw Error('Current post-import bootstrap seam changed.');
  const diagnostic=`// M40_REBUILD_BOOTSTRAP_RESULT: safe metadata only, after the unchanged original import/boot.
console.info(JSON.stringify({event:'m40_bootstrap_result',attached:m40BootstrapResult.attached,enabled:m40BootstrapResult.m40Enabled,code:m40BootstrapResult.code,durationMs:m40BootstrapResult.durationMs,fetchDurationMs:m40BootstrapResult.fetchDurationMs,loaderFetchDurationMs:m40BootstrapResult.loaderFetchDurationMs,beforeRuntimeSha256:m40BootstrapResult.beforeRuntimeSha256}));
`;
  const output=source.replace(anchor,injection+'\n'+anchor).replace(postAnchor,postAnchor+'\n'+diagnostic);
  const outputBytes=Buffer.byteLength(output),base64ArgumentBytes=Buffer.from(output).toString('base64').length;
  if(outputBytes>98000)throw Error('M40_OUTER_SOURCE_BUDGET');
  if(base64ArgumentBytes>=131072)throw Error('M40_SINGLE_ARGUMENT_BUDGET');
  await writeFile(out,output,{mode:0o600});
  return {outputPath:out,inputSha256:expected,outputSha256:sha(output),enabled,gambleEnabled,
    outputBytes,base64ArgumentBytes,maximumSourceBytes:98000,singleArgumentLimit:131072,addonFailureKeepsLegacyBoot:true,addonWritesIsolated:true,executedRuntime:false,productionDeployed:false};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  process.stdout.write(JSON.stringify(await prepareOuterWrapper(process.argv.slice(2)))+'\n');
}
