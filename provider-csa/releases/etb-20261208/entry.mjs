export {RoundHistory} from './round-history.mjs';
export {RequestSecurity} from './security/durable-entry.mjs';
import {internalReadRequest} from './security/gate.mjs';
export {WithdrawalCodes} from './withdrawal-code/durable-entry.mjs';
import {installCsa,refreshCatalog} from './worker.mjs';
import {observePlayResponse} from './play-errors.mjs';
const playerOrigin='https://superwin-player.apdiy61.workers.dev';
const previous={async fetch(request,env){
 const path=new URL(request.url).pathname;
 if(path==='/api/machine-session'||path==='/api/me'){
  try{
   const response=await fetch(await internalReadRequest(new Request(playerOrigin+path,request),env),{redirect:'manual',signal:AbortSignal.timeout(6000)});
   if(response.status>=300&&response.status<400)throw Error('PLAYER_READ_REDIRECT_REFUSED');
   return response;
  }
  catch{return Response.json({error:'PLAYER_SESSION_UNAVAILABLE'},{status:503,headers:{'cache-control':'no-store'}});}
 }
 return new Response('Not found',{status:404});
}};
const app=installCsa(previous);
export default {...app,async fetch(request,env,ctx){const response=await app.fetch(request,env,ctx);await observePlayResponse(request,response,env,ctx);return response;},scheduled(_event,env,ctx){ctx.waitUntil(refreshCatalog(env).catch(()=>console.error(JSON.stringify({event:'studio_catalog_refresh_failed'}))));}};
