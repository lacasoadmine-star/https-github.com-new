// Only Back navigation pauses the browser frame. The server grant, its native
// expiry/revocation and the monitor's explicit Exit request remain authoritative.
export function patchBackNavigationModule(source){
 const prefix='export const assets=';
 if(!source.startsWith(prefix))throw Error('CONTINUITY_ASSET_MODULE_DRIFT');
 const assets=JSON.parse(source.slice(prefix.length).trim().replace(/;$/,'')),name='play-navigation-v2.mjs',original=assets[name];
 if(!original||typeof original.body!=='string')throw Error('CONTINUITY_BACK_ASSET_MISSING');
 const remove="  try{void Promise.resolve(requestEnd()).catch(()=>{});}catch{}\n";
 const comment="// A Back navigation closes only this game's grant. The original login cookie\n// and the other Player sessions remain owned by the existing account service.";
 const actionComment="  // Keep the explicit end request alive while the browser returns to Games.\n  // Its grant ID prevents a late response from closing another game's grant.";
 let body=original.body;
 for(const anchor of[remove,comment,actionComment])if(body.split(anchor).length!==2)throw Error('CONTINUITY_BACK_SOURCE_DRIFT');
 body=body.replace(remove,'').replace(comment,'// Back pauses this browser frame and keeps the same still-authorized grant.\n// Explicit Exit and native logout/revocation keep their existing end handlers.').replace(actionComment,'  // Returning through this game URL can reuse its encrypted receipt.\n  // No new provider launch or wallet request is made by Back.');
 const monitor=assets['play-session-v3.mjs'],oldImport='/csa-assets-r3/play-navigation-v2.mjs?v=play-document-20261209-r1';
 if(!monitor||monitor.body.split(oldImport).length!==2)throw Error('CONTINUITY_MONITOR_IMPORT_DRIFT');
 return prefix+JSON.stringify({...assets,[name]:{...original,body},'play-session-v3.mjs':{...monitor,body:monitor.body.replace(oldImport,'/csa-assets-r3/play-navigation-v2.mjs?v=stable-player-continuity-v1')}})+';\n';
}
