import {installPortalBoundary} from '../../provider-csa/portal-boundary/session-guard.mjs';

const hosts=new Set(['superwinn.net','nextwin.superwinn.net','play.superwinn.net','www.superwinn.net']);
export default {
 async fetch(request,env,ctx){
  const url=new URL(request.url);
  if(url.protocol!=='https:'||!hosts.has(url.host)||url.pathname!=='/api/register')
   return new Response('Not found',{status:404,headers:{'cache-control':'no-store'}});
  return installPortalBoundary(env.PLAYER,{portal:'player'}).fetch(request,env,ctx);
 }
};
