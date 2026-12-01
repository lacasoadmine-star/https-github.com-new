import {createHash} from 'node:crypto';
const sha=value=>createHash('sha256').update(value).digest('hex');
const replaceOnce=(source,anchor,replacement,label)=>{
  if(source.split(anchor).length!==2)throw Error('M40_RUNTIME_ANCHOR_'+label);
  return source.replace(anchor,replacement);
};

export function unavailableM40Binding(){
  const unavailable=()=>{throw Object.assign(Error('M40_ADDON_UNAVAILABLE'),{code:'M40_ADDON_UNAVAILABLE',status:503});};
  return Object.freeze({publicGames:games=>games,handles:()=>false,
    state:unavailable,spin:unavailable,gamble:unavailable,
    releaseInfo:()=>({gameId:'ssg72_multi_hot_40_v1',enabled:false,gambleEnabled:false,
      addonAvailable:false,providerPrivateRngVerified:false})});
}

export async function attachM40AddonSafely(createBinding,onUnavailable){
  try{
    const binding=await createBinding();
    if(!binding||!['publicGames','handles','state','spin','gamble','releaseInfo'].every(key=>typeof binding[key]==='function'))throw Error('M40_ADDON_BINDING_INVALID');
    return binding;
  }catch{
    try{onUnavailable?.();}catch{}
    return unavailableM40Binding();
  }
}

/** Pure string transformation of the exact CURRENT decoded host. Does not
 * import/boot the server or read its private packaging inputs. The caller
 * retains the current outer boot wrapper and all its other modules unchanged.
 */
export function transformM40ExistingHost({runtimeSource,expectedSha256,
  moduleImport='./native72-batch01/m40-rebuild-binding.mjs',enabled=false,gambleEnabled=false}={}){
  if(typeof runtimeSource!=='string'||!/^([a-f0-9]{64})$/.test(expectedSha256??'')||sha(runtimeSource)!==expectedSha256)throw Error('M40_RUNTIME_SOURCE_IDENTITY');
  if(!/^\.\/native72-batch01\/[a-z0-9-]+\.mjs$/.test(moduleImport)||typeof enabled!=='boolean'||typeof gambleEnabled!=='boolean'||gambleEnabled&&!enabled)throw Error('M40_RUNTIME_CONFIGURATION');
  if(runtimeSource.includes('M40_ADDITIVE_REBUILD_20261201'))throw Error('M40_RUNTIME_ALREADY_ATTACHED');
  let source=replaceOnce(runtimeSource,
    'import {createNative72Batch01Binding} from "./native72-batch01/new90-m20-release-entry.mjs";',
    'import {createNative72Batch01Binding} from "./native72-batch01/new90-m20-release-entry.mjs";\n'+
    '// M40_ADDITIVE_REBUILD_20261201',
    'IMPORT');
  source=replaceOnce(source,
    '    }:null});\n  async function transaction(fn) {',
    '    }:null});\n'+
    '  '+unavailableM40Binding.toString()+'\n'+
    '  '+attachM40AddonSafely.toString()+'\n'+
    '  const m40=await attachM40AddonSafely(async()=>{\n'+
    '    if(!requested90?.legacyDependencies||typeof requested90.guardLegacy!=="function"||typeof requested90.guardLegacyAction!=="function")throw Error("M40_FINAL_OWNERSHIP_FACADE_REQUIRED");\n'+
    `    const {createM40Binding}=await import(${JSON.stringify(moduleImport)});\n`+
    '    return createM40Binding({dependencies:requested90.legacyDependencies,\n'+
    '      guardLegacy:(...args)=>requested90.guardLegacy(...args),guardLegacyAction:(...args)=>requested90.guardLegacyAction(...args),\n'+
    `      releaseEnabled:()=>${enabled},gambleEnabled:()=>${gambleEnabled},origin});\n`+
    '  },()=>console.warn(JSON.stringify({event:"m40_addon_unavailable",legacyHostRetained:true,m40Enabled:false})));\n'+
    '  async function transaction(fn) {',
    'FINAL_DEPENDENCIES');
  source=replaceOnce(source,'const games = native72Batch01.publicGames().map(',
    'const games = m40.publicGames(native72Batch01.publicGames()).map(','CATALOGUE');
  source=replaceOnce(source,'enabled: accepting && (!expanded.isAdditionalGame(g2.id)',
    'enabled: accepting && (g2.id !== "ssg72_multi_hot_40_v1" || g2.enabled===true) && (!expanded.isAdditionalGame(g2.id)','CATALOGUE_RELEASE_GATE');
  source=replaceOnce(source,'requested90: requested90?.releaseInfo()??null, native72Batch01:',
    'm40: m40.releaseInfo(), requested90: requested90?.releaseInfo()??null, native72Batch01:','HEALTH');
  const stateAnchor='      if (req.method === "GET" && path.startsWith("/api/state/")) {';
  source=replaceOnce(source,stateAnchor,
    '      if (req.method === "GET" && path === "/api/state/ssg72_multi_hot_40_v1") return json(await m40.state(req));\n'+stateAnchor,'STATE');
  const spinAnchor='        if (path === "/api/spin" && native72Batch01.handles(body?.gameId))';
  source=replaceOnce(source,spinAnchor,
    '        if (path === "/api/spin" && m40.handles(body?.gameId)) return json(await m40.spin(req,body));\n'+
    '        if (path === "/api/gamble" && m40.handles(body?.gameId)) return json(await m40.gamble(req,body));\n'+spinAnchor,'POST');
  return Object.freeze({runtimeSource:source,report:Object.freeze({schema:'superwin/m40-runtime-transform/v1',
    input:{bytes:Buffer.byteLength(runtimeSource),sha256:expectedSha256},output:{bytes:Buffer.byteLength(source),sha256:sha(source)},
    gameId:'ssg72_multi_hot_40_v1',enabled,gambleEnabled,
    existingWalletFacadeRetained:true,existingOwnershipGuardRetained:true,
    originalHandlersRetained:true,addonFailureKeepsLegacyBoot:true,dynamicImportIsolated:true,executesRuntime:false})});
}
