import {patchAgentRoleUi,agentRoleCss} from './agent-role-ui.mjs';
import {patchOwnerFundingUi} from './ui-patch.mjs';
import {patchAgentFinanceUi,agentMobileCss} from './agent-finance-ui.mjs';
import {patchOverviewUi}from'./overview-ui-patch.mjs';
import {DASHBOARD_OVERVIEW_PATH}from'../server/dashboard-contract.mjs';
const PATH='/api/owner-funding';
const ORIGIN='https://superwin-agent.apdiy61.workers.dev';
const AGENT_ORIGINS=new Set([ORIGIN,'https://agent.superwinn.net','https://agentsystem.superwinn.net']);
const BACKEND='https://superwin-csa-wallet-runtime-staging.up.railway.app';
const APP='/assets/agent-reference-v2134.js';
const operationPaths=new Set(['/management','/api/bt-management','/api/agent-operations','/operations','/api/local/spin','/api/local/batch-sim','/api/local/players/policy-sync','/api/local/metrics','/api/local/session','/api/withdrawals']);
export function installOwnerFunding(previous,{fetchBackend=fetch}={}){
 return {...previous,async fetch(request,env,ctx){
  const url=new URL(request.url);
  const restricted=url.pathname===DASHBOARD_OVERVIEW_PATH||['/management','/api/bt-management','/operations'].includes(url.pathname)||url.pathname.startsWith('/api/local/');
  const configWrite=!['GET','HEAD','OPTIONS'].includes(request.method)&&['/api/account-payment-settings','/api/payment-settings','/api/profile','/api/permissions','/api/account-limits','/api/credit-line','/api/commissions','/api/user-status','/api/account-parent','/api/telegram-settings','/api/reserve','/api/tournaments','/api/shops','/api/users'].includes(url.pathname);
  if(restricted&&url.pathname===DASHBOARD_OVERVIEW_PATH&&request.method!=='GET')return Response.json({error:'METHOD_NOT_ALLOWED'},{status:405});
  if(restricted||configWrite){
   if(env.PORTAL!=='agent'||!AGENT_ORIGINS.has(url.origin))return Response.json({error:'NOT_FOUND'},{status:404});
   const identity=await previous.fetch(new Request(new URL('/api/me',url.origin),{headers:{cookie:request.headers.get('cookie')||'',accept:'application/json'}}),env,ctx);
   if(!identity.ok)return Response.json({error:'LOGIN_REQUIRED'},{status:identity.status===403?403:401,headers:{'cache-control':'no-store'}});
   const user=await identity.json().catch(()=>null);
   if(user?.role!=='owner'||user.status&&user.status!=='active')return Response.json({error:'OWNER_ACCESS_REQUIRED'},{status:403,headers:{'cache-control':'no-store'}});
  }
  if(url.pathname===PATH||url.pathname===DASHBOARD_OVERVIEW_PATH||operationPaths.has(url.pathname)){
   if(env.PORTAL!=='agent'||!AGENT_ORIGINS.has(url.origin))return Response.json({error:'NOT_FOUND'},{status:404});
   const overview=url.pathname===DASHBOARD_OVERVIEW_PATH,operation=operationPaths.has(url.pathname),getOnly=overview||['/api/agent-operations','/api/bt-management'].includes(url.pathname)&&request.method==='GET'||['/management','/operations','/api/local/metrics','/api/local/session'].includes(url.pathname);
   if(!(getOnly?['GET']:operation?['POST']:['GET','POST']).includes(request.method))return Response.json({error:'METHOD_NOT_ALLOWED'},{status:405});
   if(request.method==='POST'&&request.headers.get('origin')!==url.origin)return Response.json({error:'ORIGIN_NOT_ALLOWED'},{status:403});
   // Apply the same existing private origin/VPN/rate preflight as all Agent APIs.
   const headers=new Headers(request.headers);headers.set('x-guard-content-length',headers.get('content-length')||'0');headers.delete('content-length');headers.delete('content-encoding');
   const gate=await env.STUDIO_GAMES.fetch(new Request('https://gate'+url.pathname,{method:request.method,headers}));
   if(gate.status!==204)return gate;
   const outbound=new Headers();for(const key of ['cookie','origin','content-type'])if(request.headers.has(key))outbound.set(key,request.headers.get(key));
   if(outbound.get('origin')===url.origin)outbound.set('origin',ORIGIN);
   try{
    let body;
    if(request.method==='POST'){
     const reader=request.body?.getReader(),chunks=[];let length=0;
     if(reader)try{while(true){const {value,done}=await reader.read();if(done)break;length+=value.length;if(length>(operation?8192:4096)){await reader.cancel();return Response.json({error:'REQUEST_TOO_LARGE'},{status:413});}chunks.push(value);}}finally{reader.releaseLock();}
     body=new Uint8Array(length);let offset=0;for(const chunk of chunks){body.set(chunk,offset);offset+=chunk.length;}
    }
    const response=await fetchBackend(new Request(BACKEND+url.pathname+(overview?url.search:''),{method:request.method,headers:outbound,body,redirect:'manual',signal:AbortSignal.timeout(15000)}));
    if(response.status>=300&&response.status<400)throw Error('FUNDING_BACKEND_REDIRECT');
    const resultHeaders=new Headers({'content-type':['/operations','/management'].includes(url.pathname)?'text/html; charset=utf-8':'application/json; charset=utf-8','cache-control':'private, no-store','x-content-type-options':'nosniff'});if(response.headers.has('content-security-policy'))resultHeaders.set('content-security-policy',response.headers.get('content-security-policy'));
    return new Response(response.body,{status:response.status,headers:resultHeaders});
   }catch{return Response.json({error:overview?'Overview could not be loaded.':'Credit could not be confirmed. Retry the same request.'},{status:503,headers:{'cache-control':'no-store'}});}
  }
  const response=await previous.fetch(request,env,ctx);
  if(request.method!=='GET'||response.status!==200||!['/',APP].includes(url.pathname))return response;
  const headers=new Headers(response.headers);for(const key of ['content-length','content-encoding','etag','last-modified'])headers.delete(key);headers.set('cache-control','no-store');headers.set('x-owner-funding','1');
  const source=await response.text();
  const body=url.pathname===APP?patchAgentRoleUi(patchAgentFinanceUi(patchOverviewUi(patchOwnerFundingUi(source)))):source.replace(/<meta\s+name=[\"']viewport[\"'][^>]*>/i,'<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover">').replace('</head>','<style>'+agentMobileCss+agentRoleCss+'</style></head>').replace(/(\/assets\/agent-reference-v2134\.js)(?:\?[^"']*)?/, '$1?owner-funding=20261205-owner-access-r2');
  return new Response(body,{status:200,headers});
 }};
}
