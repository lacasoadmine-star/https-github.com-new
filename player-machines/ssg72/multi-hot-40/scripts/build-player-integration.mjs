// Local source preparation only; retains the prior Worker and all its bindings.
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {buildM40PlayerEntry} from '../worker.mjs';
const sha=source=>createHash('sha256').update(source).digest('hex');
export async function buildM40PlayerModules({previousModule='./requested82pairr1/entry.mjs'}={}){
 const catalogue=await readFile(new URL('../catalogue.mjs',import.meta.url),'utf8');
 const files={'m40-player-entry-20261201.mjs':buildM40PlayerEntry({previousModule}),'m40-catalogue-20261201.mjs':catalogue};
 const modules=Object.entries(files).map(([name,source])=>({name,type:'application/javascript+module',bytes:Buffer.byteLength(source),sha256:sha(source)}));
 const combinedBytes=modules.reduce((sum,module)=>sum+module.bytes,0);
 if(combinedBytes>3912)throw Error('M40_COMBINED_MAIN_BUDGET');
 return{mainModule:modules[0].name,files,modules,combinedBytes,maximumCombinedBytes:3912,gate:'canonical-enabled-exact-three-pins',productionMutation:false};
}
