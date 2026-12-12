// Keep the authenticated management service out of search results. All original
// requests, cookies, status codes and response bodies remain authoritative.
export function privateAgent(previous){return{...previous,async fetch(request,env,ctx){
 const response=await previous.fetch(request,env,ctx);
 const headers=new Headers(response.headers);headers.set('x-robots-tag','noindex, nofollow, noarchive');
 return new Response(response.body,{status:response.status,statusText:response.statusText,headers});
}};}
