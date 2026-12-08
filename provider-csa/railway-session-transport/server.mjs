import {createServer} from 'node:http';
import {createSessionTransport} from './transport.mjs';
const handle=createSessionTransport();
const server=createServer(async(req,res)=>{
 try{
  const chunks=[];let size=0;
  for await(const chunk of req){size+=chunk.length;if(size>8192){res.writeHead(413,{'cache-control':'no-store'});res.end();return;}chunks.push(chunk);}
  const body=chunks.length?Buffer.concat(chunks):undefined;
  const request=new Request('http://transport.internal'+req.url,{method:req.method,headers:req.headers,body:!['GET','HEAD'].includes(req.method)?body:undefined});
  const response=await handle(request);res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
 }catch{if(!res.headersSent)res.writeHead(500,{'cache-control':'no-store'});res.end();}
});
server.headersTimeout=10000;server.requestTimeout=20000;server.keepAliveTimeout=5000;
server.listen(Number(process.env.PORT||3000),'0.0.0.0');
process.once('SIGTERM',()=>{server.close();server.closeIdleConnections();});
