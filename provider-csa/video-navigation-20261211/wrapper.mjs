export const navigationAsset='/csa-assets-r3/video-navigation.mjs?v=20261211-r1';
export function withVideoNavigation(retained,client){return {...retained,async fetch(request,env,ctx){
 const url=new URL(request.url);
 if(request.method==='GET'&&url.pathname==='/csa-assets-r3/video-navigation.mjs')return new Response(client,{headers:{'content-type':'application/javascript; charset=utf-8','cache-control':'public, max-age=300','x-content-type-options':'nosniff'}});
 const response=await retained.fetch(request,env,ctx);
 if(request.method!=='POST'||url.pathname!=='/_csa/presentation'||url.searchParams.get('path')!=='/'||response.status!==200||!response.headers.get('content-type')?.includes('text/html'))return response;
 const body=await response.text();
 if(!body.includes('/zplay-player-20261119-play-now-r1/player-app.mjs')||body.includes('/assets/agent-reference-v2134.js'))return new Response(body,response);
 const headers=new Headers(response.headers);for(const name of ['content-length','content-encoding','etag'])headers.delete(name);headers.set('cache-control','private, no-store');
 return new Response(body.replace('</head>','<script type="module" src="'+navigationAsset+'"></script></head>'),{status:response.status,statusText:response.statusText,headers});
}};}
