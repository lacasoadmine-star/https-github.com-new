import {fail} from './contract.mjs';
const routes=Object.freeze({
 '/api/agent-withdrawal-request':'issue',
 '/api/agent-withdrawal-lookup':'lookup',
 '/api/agent-withdrawal-settle':'settle',
 '/api/withdrawal-code-ticket':'resume',
 '/api/withdrawal-code-cancel':'cancel',
});
export function createWithdrawalCodeHandler({store,origins,legacyHandler}={}){
 if(!store||!Array.isArray(origins)||!origins.length)fail('WITHDRAWAL_ROUTER_CONFIG_REQUIRED',503);
 const allowed=new Set(origins.map(origin=>{if(new URL(origin).origin!==origin)fail('INVALID_ORIGIN',503);return origin;}));
 const response=(body,status=200,origin)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store','Vary':'Origin',...(allowed.has(origin)?{'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Credentials':'true'}:{})}});
 return async function handler(request){
  const route=routes[new URL(request.url).pathname];if(!route)return null;
  const origin=request.headers.get('origin');
  try{
   if(!allowed.has(origin))fail('ORIGIN_NOT_ALLOWED',403);
   if(request.method==='OPTIONS')return new Response(null,{status:204,headers:{'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Credentials':'true','Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'Content-Type','Vary':'Origin'}});
   if(request.method!=='POST')fail('METHOD_NOT_ALLOWED',405);
   if(!/^application\/json(?:;|$)/i.test(request.headers.get('content-type')||''))fail('JSON_REQUIRED',415);
   const raw=await request.text();if(Buffer.byteLength(raw)>8192)fail('BODY_TOO_LARGE',413);
   let body;try{body=JSON.parse(raw);}catch{fail('INVALID_JSON',400);}
   if(!body||typeof body!=='object'||Array.isArray(body))fail('INVALID_BODY',400);
   // Previously issued numeric tickets remain owned by the existing implementation.
   if(['lookup','settle'].includes(route)&&/^\d{5}$/.test(body.code||'')&&legacyHandler)return legacyHandler(new Request(request.url,{method:request.method,headers:request.headers,body:raw}));
   const result=await store[route](request,['resume','cancel'].includes(route)?body.id:body);
   return response(result,200,origin);
  }catch(error){return response({error:error.code||'WITHDRAWAL_UNAVAILABLE'},error.status||503,origin);}
 };
}
