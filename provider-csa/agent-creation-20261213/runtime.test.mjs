import test from 'node:test';import assert from 'node:assert/strict';import{readFile}from'node:fs/promises';import{pathToFileURL}from'node:url';
test('actual Worker creation boundary preserves original runtime identity and rejects redirect and cross-portal access',async()=>{
 const {Miniflare,convertV4MiniflareOptions}=await import(pathToFileURL(process.env.MINIFLARE_MODULE));
 const boundary=await readFile(new URL('./boundary.mjs',import.meta.url),'utf8');
 const source=boundary+`
 const previous={fetch:async request=>new URL(request.url).pathname==='/api/me'?Response.json({role:'agent',status:'active'}):new Response('existing')};
 const handler=installAgentCreation(previous,{fetcher:async request=>request.headers.get('cookie')==='fixture=redirect'?Response.redirect('https://foreign.invalid',303):Response.json({method:request.method,body:request.method==='POST'?await request.text():null,manual:request.redirect==='manual'})});
 export default {fetch(request,env,ctx){return handler.fetch(request,{PORTAL:new URL(request.url).hostname.startsWith('player.')?'player':'agent',STUDIO_GAMES:{fetch:async()=>new Response(null,{status:204})}},ctx);}};
 `;
 const options={workers:[{name:'agent-creation-fixture',modules:true,script:source,compatibilityDate:'2026-10-17'}]},mf=new Miniflare(convertV4MiniflareOptions?convertV4MiniflareOptions(options):options),origin='https://agentsystem.superwinn.net';
 try{
  for(const method of['GET','POST']){
   const payload=' {"fixture":"original bytes"} ',init={method,headers:{origin,cookie:'fixture=ok','content-type':'application/json'},...(method==='POST'?{body:payload}:{})};
   const r=await mf.dispatchFetch(origin+'/api/agent-creation',init);assert.equal(r.status,200,await r.clone().text());const v=await r.json();assert(v.manual);assert.equal(v.body,method==='POST'?payload:null);
   assert.equal((await mf.dispatchFetch(origin+'/api/agent-creation',{...init,headers:{...init.headers,cookie:'fixture=redirect'}})).status,503);
  }
  assert.equal((await mf.dispatchFetch('https://player.superwinn.net/api/agent-creation')).status,404);
  assert.equal(await(await mf.dispatchFetch(origin+'/api/transfer')).text(),'existing');
  assert.equal((await mf.dispatchFetch(origin+'/api/agent-creation',{method:'POST',headers:{origin:'https://foreign.invalid'}})).status,403);
 }finally{await mf.dispose();}
});
