import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';

test('actual Worker runtime retains native identity and refuses redirected monetary requests',async()=>{
 if(!process.env.MINIFLARE_MODULE)throw Error('MINIFLARE_MODULE_REQUIRED');
 const {Miniflare,convertV4MiniflareOptions}=await import(pathToFileURL(process.env.MINIFLARE_MODULE));
 const sources=await Promise.all([
  readFile(new URL('./boundary.mjs',import.meta.url),'utf8'),
  readFile(new URL('../core-owner-spin-20261210/agent-boundary.mjs',import.meta.url),'utf8')
 ]);
 const origin='https://agentsystem.superwinn.net';
 for(const [index,install] of ['installManagementBoundary','installOwnerAccountApi'].entries()){
  const entry=sources[index]+`
   const previous={fetch:async request=>request.headers.get('cf-connecting-ip')==='192.0.2.3'?Response.json({role:'owner',status:'active'}):Response.json({error:'CLIENT_CONTEXT_REQUIRED'},{status:401})};
   const handler=${install}(previous,{fetcher:async request=>{
    if(request.redirect!=='manual')throw Error('MANUAL_REDIRECT_REQUIRED');
    if(request.headers.get('cookie')==='fixture=redirect')return Response.redirect('https://foreign.invalid/',303);
    return Response.json({ok:true,method:request.method,body:request.method==='POST'?await request.text():null});
   }});
   export default {fetch(request,env,ctx){return handler.fetch(request,{PORTAL:'agent',STUDIO_GAMES:{fetch:async()=>new Response(null,{status:204})}},ctx);}};
  `;
  const options={workers:[{name:'management-fixture',modules:true,script:entry,compatibilityDate:'2026-10-17'}]};
  const mf=new Miniflare(convertV4MiniflareOptions?convertV4MiniflareOptions(options):options);
  try{
   const path=index===0?'/api/owner-payment-review':'/api/bt-management';
   for(const method of ['GET','POST']){
    const body=' {"operation":"fixture-only"} ';
    const init={method,headers:{origin,'cf-connecting-ip':'192.0.2.3','content-type':'application/json',cookie:'fixture=ok'},...(method==='POST'?{body}:{})};
    const good=await mf.dispatchFetch(origin+path,init);
    assert.equal(good.status,200,await good.clone().text());
    const result=await good.json();assert.equal(result.method,method);assert.equal(result.body,method==='POST'?body:null);
    const denied=await mf.dispatchFetch(origin+path,{...init,headers:{...init.headers,cookie:'fixture=redirect'}});
    assert.equal(denied.status,503);assert.equal(denied.headers.get('location'),null);
   }
   const missing=await mf.dispatchFetch(origin+path);assert.equal(missing.status,401);
  }finally{await mf.dispose();}
 }
});
