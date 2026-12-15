// Query-based entry points can miss the exact "/" route. Use the original
// Player module and load the same dashboard once on those documents.
export async function services(request,env){
 const response=await env.PLAYER.fetch(request);
 if(request.method!=='GET'||response.status!==200||!/(?:java|ecma)script/i.test(response.headers.get('content-type')||''))return response;
 const body=await response.text(),headers=new Headers(response.headers);
 for(const name of ['etag','content-length','content-encoding','last-modified'])headers.delete(name);
 headers.set('x-sw-mobile','r1');
 return new Response(body+`
;if(location.pathname==='/' && !document.documentElement.dataset.swDashboard &&
 !document.querySelector('script[src="/seo-title.js"]')){
  const script=document.createElement('script');
  script.src='/seo-title.js';
  document.head.append(script);
}
`,{headers});
}
