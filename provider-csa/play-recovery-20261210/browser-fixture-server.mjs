// Loopback TLS only. The real workerd launch runs against mocked official APIs;
// the retained native dashboard document is represented by one original root.
import https from'node:https';import{readFileSync}from'node:fs';import{playFixture,gamePath}from'./play-fixture.mjs';
import{installLaunchRecovery}from'../releases/play-recovery-20261210/launch-recovery.mjs';
let f,origin;
const env={PORTAL:'player',REQUEST_GUARD_SECRET:'isolated-internal-read-proof-secret-at-least-32-bytes'};
const root=installLaunchRecovery({fetch:async()=>new Response('<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Original Games fixture</title><style>body{margin:0;background:#0e1b2b;color:white;font:16px/1.5 system-ui}.player-main{box-sizing:border-box;padding:16px;width:100%}button{font:inherit;min-height:44px}h1{font-size:24px}</style></head><body><div id="root"><main class="player-main"><h1>Original Games fixture</h1><form method="POST" action="'+gamePath+'"><input type="hidden" name="mode" value="real"><button>Play fixture</button></form></main></div></body></html>',{headers:{'content-type':'text/html; charset=utf-8'}})});
const counts=()=>({providerPosts:f.calls.filter(c=>c.path==='/v1/sessions').length,creates:f.calls.filter(c=>c.action==='create').length,opens:f.calls.filter(c=>c.action==='open').length,moneyWrites:f.calls.filter(c=>/debit|credit/.test(c.path||'')).length});
const server=https.createServer({key:readFileSync(process.env.CSA_BROWSER_KEY),cert:readFileSync(process.env.CSA_BROWSER_CERT)},async(req,res)=>{
 try{
  if(req.method==='GET'&&req.url==='/counts'){res.setHeader('content-type','application/json');return res.end(JSON.stringify(counts()));}
  let body='';for await(const chunk of req)body+=chunk;const target='https://'+req.headers.host+req.url,url=new URL(target),headers=new Headers();
  for(const[name,value]of Object.entries(req.headers))if(!['host','content-length','content-encoding'].includes(name))headers.set(name,value);
  const request=new Request(target,{method:req.method,headers,body:['GET','HEAD'].includes(req.method)?undefined:body});
  const response=url.origin===origin&&url.pathname==='/'?await root.fetch(request,env,{}):await f.runtime.dispatchFetch(target,{method:req.method,headers,body:['GET','HEAD'].includes(req.method)?undefined:body,redirect:'manual'});
  const out=Object.fromEntries(response.headers);if(response.headers.getSetCookie?.().length)out['set-cookie']=response.headers.getSetCookie();
  res.writeHead(response.status,out);res.end(Buffer.from(await response.arrayBuffer()));
 }catch(error){res.statusCode=500;res.end(JSON.stringify({error:error.message}));}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));origin='https://superwinn.net:'+server.address().port;
f=await playFixture({failure:true,fixtureOrigin:origin});console.log(JSON.stringify({port:server.address().port,origin}));
process.on('SIGTERM',()=>{server.close(()=>{void f.runtime.dispose().then(()=>process.exit(0));});server.closeIdleConnections();});
