import {brandAsset,brandedResponse} from './nextwin-brand-20261204.mjs';
export const CANONICAL_ORIGIN='https://superwin-player.apdiy61.workers.dev';
export const ALIAS_ORIGIN='https://nextwin.superwinn.net';
export function upstreamRequest(request){
 const original=new URL(request.url);
 if(original.origin!==ALIAS_ORIGIN)throw Error('ALIAS_HOST_REQUIRED');
 const target=new URL(original.pathname+original.search,CANONICAL_ORIGIN);
 if(['/en','/en/'].includes(target.pathname)){
  if(!['GET','HEAD'].includes(request.method))throw Error('EN_READ_ONLY');
  target.pathname='/';
 }
 const headers=new Headers(request.headers);
 // Only this actual same-origin browser request is normalized. Foreign origins,
 // cookies and the canonical service's authorization remain authoritative.
 if(headers.get('origin')===ALIAS_ORIGIN)headers.set('origin',CANONICAL_ORIGIN);
 headers.delete('x-forwarded-host');headers.delete('x-original-host');
 return new Request(target,request.method==='GET'||request.method==='HEAD'?{method:request.method,headers}:{method:request.method,headers,body:request.body,duplex:'half'});
}
export function installAlias(){
 return {async fetch(request,env){
  const offered=new URL(request.url);
  if(offered.origin!==ALIAS_ORIGIN)return new Response('Not found',{status:404});
  const asset=brandAsset(request);if(asset)return asset;
  if(['/en','/en/'].includes(offered.pathname)&&!['GET','HEAD'].includes(request.method))return new Response('Method not allowed',{status:405});
  let upstream;try{upstream=upstreamRequest(request);}catch{return new Response('Invalid request',{status:400});}
  const response=await env.PLAYER.fetch(upstream);
  const headers=new Headers(response.headers),location=headers.get('location');
  if(location){try{const target=new URL(location,CANONICAL_ORIGIN);if(target.origin===CANONICAL_ORIGIN){target.host=offered.host;headers.set('location',target.href);}}catch{}}
  const retained=new Response(response.body,{status:response.status,statusText:response.statusText,headers});
  return request.method==='GET'&&['/','/en','/en/'].includes(offered.pathname)?brandedResponse(retained):retained;
 }};
}
export default installAlias();
