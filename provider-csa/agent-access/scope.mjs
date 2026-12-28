// Existing account and payment handlers authorize the standard Agent role.
// The new tier uses the narrower, target-checked agent management operations.
const actions=new Set(['users','transfer','agent-withdraw','agent-withdrawal-lookup','agent-withdrawal-settle',
 'withdrawal-cancel','deposit-retry','credit-line','commissions','agent-operations','self-deposit',
 'account-parent','account-limits','account-payment-settings','user-status','permissions','shops']);
export async function agentScope(request,env){
 if(request.method!=='POST'||!request.headers.get('cookie')?.includes('sw_session='))return;
 const url=new URL(request.url);
 if(!url.pathname.startsWith('/api/')||!actions.has(url.pathname.slice(5).replace(/\/$/,'')))return;
 const deny=(error,status)=>Response.json({error},{status,headers:{'cache-control':'private, no-store'}});
 if(request.headers.get('origin')!==url.origin)return deny('ORIGIN_NOT_ALLOWED',403);
 const headers=new Headers(request.headers);
 for(const k of ['content-type','content-length','content-encoding','x-guard-content-length','if-modified-since','if-none-match','range'])headers.delete(k);
 headers.set('accept','application/json');
 try{
  const response=await env.OWNER_CHECK.fetch(new Request(url.origin+'/api/agent-creation',{headers,redirect:'manual'}));
  if(!response.ok)return deny('AGENT_ACCESS_REQUIRED',[401,403].includes(response.status)?response.status:503);
  const actor=(await response.json()).actor;
  if(!actor?.id)return deny('AGENT_ACCESS_REQUIRED',503);
  if(actor.tier==='super_admin')return deny('USE_AGENT_MANAGEMENT',403);
 }catch{return deny('AGENT_ACCESS_UNAVAILABLE',503)}
}
