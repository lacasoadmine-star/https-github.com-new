// Loopback TLS server: redirects and Secure cookies use real Chromium transport.
// DNS maps every browser host to this server or NXDOMAIN. No production traffic.
import https from'node:https';import{readFileSync}from'node:fs';import{playFixture,gamePath}from'./play-fixture.mjs';
let f,origin;
const server=https.createServer({key:readFileSync(process.env.CSA_BROWSER_KEY),cert:readFileSync(process.env.CSA_BROWSER_CERT)},async(req,res)=>{
 try{
  if(req.method==='GET'&&req.url==='/counts'){res.setHeader('content-type','application/json');return res.end(JSON.stringify({providerPosts:f.calls.filter(c=>c.path==='/v1/sessions').length,creates:f.calls.filter(c=>c.action==='create').length,opens:f.calls.filter(c=>c.action==='open').length,moneyWrites:f.calls.filter(c=>/debit|credit/.test(c.path||'')).length}));}
  let body='';for await(const chunk of req)body+=chunk;const target='https://'+req.headers.host+req.url,url=new URL(target);let response;
  if(url.origin===origin&&url.pathname==='/')response=new Response('<!doctype html><title>Isolated browser fixture</title><h1>Isolated browser fixture</h1><form method="POST" action="'+gamePath+'"><input type="hidden" name="mode" value="real"><button>Play fixture</button></form>',{headers:{'content-type':'text/html'}});
  else if(url.origin===origin&&url.pathname.startsWith('/player-v236/'))response=new Response('// isolated presence fixture',{headers:{'content-type':'text/javascript'}});
  else if(url.hostname==='api.casinosoftwareaggregator.com'&&url.pathname==='/play/isolated-native-token')response=new Response('<!doctype html><title>Isolated frame</title><p id="isolated-frame">Already-created launch fixture</p>',{headers:{'content-type':'text/html'}});
  else{const headers=new Headers();for(const[name,value]of Object.entries(req.headers))if(!['host','content-length','content-encoding'].includes(name))headers.set(name,value);response=await f.runtime.dispatchFetch(target,{method:req.method,headers,body:['GET','HEAD'].includes(req.method)?undefined:body,redirect:'manual'});}
  res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
 }catch(error){res.statusCode=500;res.end(JSON.stringify({error:error.message}));}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));origin='https://superwinn.net:'+server.address().port;
f=await playFixture({fixtureOrigin:origin});console.log(JSON.stringify({port:server.address().port,origin}));
process.on('SIGTERM',()=>{server.close(()=>{void f.runtime.dispose().then(()=>process.exit(0));});server.closeIdleConnections();});
