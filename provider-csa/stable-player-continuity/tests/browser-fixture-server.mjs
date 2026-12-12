// Loopback-only TLS and synthetic game frames. No real account or money API.
import https from'node:https';import{readFileSync}from'node:fs';import{gunzipSync}from'node:zlib';import{multiGameFixture}from'./multigame-fixture.mjs';
const baseline=JSON.parse(gunzipSync(Buffer.from(readFileSync(new URL('../baseline/provider162.modules.json.gz.b64',import.meta.url),'utf8').trim(),'base64')).toString('utf8'));
const oldAssets=JSON.parse(baseline['assets.mjs'].slice('export const assets='.length).trim().replace(/;$/,''));
let f,origin;
const totals=()=>({providerPosts:f.calls.filter(c=>c.providerSession).length,providerPlayerIds:[...new Set(f.calls.filter(c=>c.providerSession).map(c=>c.playerId))],creates:f.calls.filter(c=>c.action==='create').length,opens:f.calls.filter(c=>c.action==='open').length,ends:f.calls.filter(c=>c.action==='end').length,moneyWrites:f.calls.filter(c=>/debit|credit|withdraw|deposit/.test(c.path||'')).length});
const server=https.createServer({key:readFileSync(process.env.CSA_BROWSER_KEY),cert:readFileSync(process.env.CSA_BROWSER_CERT)},async(req,res)=>{
 try{
  if(req.method==='GET'&&req.url==='/counts'){res.setHeader('content-type','application/json');return res.end(JSON.stringify(totals()));}
  let body='';for await(const chunk of req)body+=chunk;const target='https://'+req.headers.host+req.url,url=new URL(target);let response;
  if(url.origin===origin&&url.pathname==='/')response=new Response('<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Original Games fixture</title></head><body><div id="root"><h1>Original Games fixture</h1>'+['gamea','gameb'].map(game=>'<form method="POST" action="/games/csa_'+game+'"><input type="hidden" name="mode" value="real"><button>Play '+game+'</button></form>').join('')+'</div></body></html>',{headers:{'content-type':'text/html; charset=utf-8'}});
  else if(url.origin===origin&&url.pathname==='/_player/presence')response=Response.json({active:true});
  else if(url.origin===origin&&(url.pathname==='/csa-assets-r3/play-session-v3.mjs'&&url.searchParams.get('v')==='session-20261211-etb'||url.pathname==='/csa-assets-r3/play-navigation-v2.mjs'&&url.searchParams.get('v')==='play-document-20261209-r1'))response=new Response(oldAssets[url.pathname.split('/').at(-1)].body,{headers:{'content-type':'application/javascript; charset=utf-8','cache-control':'public, max-age=31536000, immutable'}});
  else if(url.hostname==='api.casinosoftwareaggregator.com'&&/^\/play\/isolated_game[abc]_\d+$/.test(url.pathname))response=new Response('<!doctype html><html><head><title>Isolated studio frame</title></head><body><p id="isolated-game">'+url.pathname+'</p></body></html>',{headers:{'content-type':'text/html; charset=utf-8'}});
  else{const headers=new Headers();for(const[name,value]of Object.entries(req.headers))if(!['host','content-length','content-encoding'].includes(name))headers.set(name,value);response=await f.runtime.dispatchFetch(target,{method:req.method,headers,body:['GET','HEAD'].includes(req.method)?undefined:body,redirect:'manual'});}
  const headers=Object.fromEntries(response.headers);const cookies=response.headers.getSetCookie?.();if(cookies?.length)headers['set-cookie']=cookies;
  res.writeHead(response.status,headers);res.end(Buffer.from(await response.arrayBuffer()));
 }catch(error){res.statusCode=500;res.end(JSON.stringify({error:error.message}));}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));origin='https://superwinn.net:'+server.address().port;f=await multiGameFixture({origin});console.log(JSON.stringify({port:server.address().port,origin}));
process.on('SIGTERM',()=>{server.close(()=>{void f.runtime.dispose().then(()=>process.exit(0));});server.closeIdleConnections();});
