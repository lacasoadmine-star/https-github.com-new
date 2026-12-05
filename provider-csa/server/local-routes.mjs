import {readBody,response} from './contract.mjs';
import {createLocalEngine} from './local-engine.mjs';
import migration from './local-schema.sql';
import dashboard from './index.html';
export const LOCAL_ROUTES=Object.freeze(['/api/local/spin','/api/local/batch-sim','/api/local/players/policy-sync','/api/local/metrics','/api/local/session','/api/withdrawals','/operations']);
const ownOrigins=new Set(['https://superwin-player.apdiy61.workers.dev','https://superwinn.net','https://www.superwinn.net','https://play.superwinn.net','https://nextwin.superwinn.net','https://superwin-agent.apdiy61.workers.dev','https://agent.superwinn.net','https://agentsystem.superwinn.net']);
export async function createLocalRoutes({pool,readPool=pool,env=process.env,onError=()=>{},now=Date.now,installSchema=true}){
 let engine;
 try{if(installSchema){const client=await pool.connect();try{await client.query(migration);}catch(e){await client.query('ROLLBACK').catch(()=>{});throw e;}finally{client.release();}}engine=createLocalEngine({pool,readPool,env,onError,now});}catch(e){try{onError({event:'local_engine_initialization_failed',code:e.code||'INITIALIZATION_ERROR'});}catch{}}
 const handler=async request=>{
  const url=new URL(request.url),path=url.pathname;if(!LOCAL_ROUTES.includes(path))return null;
  if(path==='/operations'){
   if(request.method!=='GET')return response({error:'METHOD_NOT_ALLOWED'},405);
   return new Response(dashboard,{headers:{'content-type':'text/html; charset=utf-8','cache-control':'private, no-store','x-content-type-options':'nosniff','content-security-policy':"default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",'referrer-policy':'same-origin'}});
  }
  if(url.search)return response({error:'QUERY_NOT_ALLOWED'},400);
  const get=['/api/local/metrics','/api/local/session'].includes(path);if(request.method!==(get?'GET':'POST'))return response({error:'METHOD_NOT_ALLOWED'},405);
  // Reject unauthenticated requests before checking out a financial connection.
  if(!/(?:^|;\s*)sw_session=[a-f0-9]{64}(?:;|$)/.test(request.headers.get('cookie')||''))return response({error:'LOGIN_REQUIRED'},401);
  if(!get&&!ownOrigins.has(request.headers.get('origin')))return response({error:'ORIGIN_NOT_ALLOWED'},403);
  if(!engine)return response({error:'ATOMIC_SERVICE_UNAVAILABLE'},503);
  try{
   if(get)return response(await engine[path.endsWith('/session')?'session':'metrics'](request));
   if(!/^application\/json(?:;|$)/i.test(request.headers.get('content-type')||''))return response({error:'JSON_REQUIRED'},415);
   const raw=await readBody(request,8192);let body;try{body=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw));}catch{return response({error:'INVALID_JSON'},400);}
   const method={'/api/local/spin':'spin','/api/local/batch-sim':'batch','/api/local/players/policy-sync':'policySync','/api/withdrawals':'withdrawal'}[path];
   return response(await engine[method](request,body));
  }catch(e){if(!e.status)try{onError({event:'local_request_failed',code:e.code||'INTERNAL_ERROR'});}catch{}return response({status:'ERROR',error:e.status?e.code:'ATOMIC_SERVICE_UNAVAILABLE'},e.status||503);}
 };handler.ready=!!engine;return handler;
}
