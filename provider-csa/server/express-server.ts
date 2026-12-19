import {providerDelivery} from './provider-delivery.mjs';
import express,{type Request as ExpressRequest,type Response as ExpressResponse,type NextFunction} from 'express';
import {createServer} from 'node:http';
type WalletApplication={fetch(request:Request):Promise<Response>};
/** Raw bytes are preserved through HMAC verification; no JSON body parser. */
export function createWalletExpressServer(application:WalletApplication,env=process.env){
 const deliver=providerDelivery(application,env);
 const app=express();app.disable('x-powered-by');app.set('trust proxy',false);
 app.use(express.raw({type:()=>true,limit:64*1024,inflate:false}));
 app.use(async(req:ExpressRequest,res:ExpressResponse,next:NextFunction)=>{
  try{
   const headers=new Headers();for(const[name,value]of Object.entries(req.headers))if(value!==undefined)headers.set(name,Array.isArray(value)?value.join(','):value);
   const init:RequestInit={method:req.method,headers};if(!['GET','HEAD'].includes(req.method))init.body=new Uint8Array(Buffer.isBuffer(req.body)?req.body:Buffer.alloc(0)).buffer;
   const result=await deliver(new Request(new URL(req.originalUrl,'http://wallet.internal'),init));
   res.status(result.status);for(const[name,value]of result.headers)res.setHeader(name,value);
   if(req.method==='HEAD')res.end();else res.end(Buffer.from(await result.arrayBuffer()));
  }catch(error){next(error);}
 });
 app.use((error:{type?:string;status?:number},req:ExpressRequest,res:ExpressResponse,_next:NextFunction)=>{
  if(res.headersSent){res.end();return;}
  const legacy=req.path==='/api/csa/wallet',status=error.type==='entity.too.large'?413:error.status===415?415:503;
  res.status(legacy?200:status).set('Cache-Control','private, no-store').json(legacy?{status:'ERROR'}:{status:'ERROR',error:status===413?'BODY_TOO_LARGE':status===415?'CONTENT_ENCODING_NOT_SUPPORTED':'WALLET_UNAVAILABLE'});
 });
 const server=createServer(app);server.requestTimeout=10000;server.headersTimeout=8000;server.keepAliveTimeout=5000;return server;
}
