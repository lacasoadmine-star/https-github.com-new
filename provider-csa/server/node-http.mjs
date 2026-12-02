import {createServer} from 'node:http';
import {Readable} from 'node:stream';
// Transport only: preserve callback bytes and headers for the existing HMAC adapter.
export function createWalletHttpServer(app){
 const server=createServer(async(incoming,outgoing)=>{
  try{
   const method=incoming.method||'GET';
   const request=new Request(new URL(incoming.url||'/','http://wallet.internal'),{
    method,headers:incoming.headers,...(!['GET','HEAD'].includes(method)?{body:Readable.toWeb(incoming),duplex:'half'}:{})
   });
   const response=await app.fetch(request);
   outgoing.writeHead(response.status,Object.fromEntries(response.headers));
   if(!response.body||method==='HEAD')outgoing.end();
   else Readable.fromWeb(response.body).on('error',()=>outgoing.destroy()).pipe(outgoing);
  }catch{
   if(outgoing.headersSent){outgoing.destroy();return;}
   outgoing.writeHead(503,{'content-type':'application/json','cache-control':'no-store'});
   outgoing.end(JSON.stringify(incoming.url?.split('?')[0]==='/api/csa/wallet'?{status:'ERROR'}:{error:'CSA_WALLET_UNAVAILABLE'}));
  }
 });
 server.requestTimeout=10000;server.headersTimeout=8000;server.keepAliveTimeout=5000;
 return server;
}
