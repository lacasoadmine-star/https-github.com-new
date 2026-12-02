export {RequestSecurity} from './security/durable-entry.mjs';
import {internalReadRequest} from './security/gate.mjs';
export {WithdrawalCodes} from './withdrawal-code/durable-entry.mjs';
import {installCsa,refreshCatalog} from './worker.mjs';
const playerOrigin='https://superwin-player.apdiy61.workers.dev';
const previous={async fetch(request,env){const path=new URL(request.url).pathname;if(path==='/api/machine-session'||path==='/api/me')return fetch(await internalReadRequest(new Request(playerOrigin+path,request),env),{redirect:'error'});return new Response('Not found',{status:404});}};
const app=installCsa(previous);
export default {...app,scheduled(_event,env,ctx){ctx.waitUntil(refreshCatalog(env).catch(()=>console.error(JSON.stringify({event:'studio_catalog_refresh_failed'}))));}};
