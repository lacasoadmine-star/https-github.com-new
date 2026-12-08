import {servicesCss} from './style.mjs';
import {SERVICES_REVISION as REVISION} from './client.mjs';
export function installPlayerServices(previous,client){return {...previous,async fetch(request,env,ctx){
 const url=new URL(request.url),path=url.pathname;
 if(request.method==='GET'&&['/csa-assets-r3/player-services.mjs','/csa-assets-r3/player-services.css'].includes(path))return new Response(path.endsWith('.mjs')?client+'\ninstallPlayerServices();\n':servicesCss,{headers:{'content-type':path.endsWith('.mjs')?'application/javascript; charset=utf-8':'text/css; charset=utf-8','cache-control':'public, max-age=300','x-content-type-options':'nosniff','x-superwin-services':REVISION}});
 const response=await previous.fetch(request,env,ctx);
 const html=request.method==='POST'&&path==='/_csa/presentation'&&url.searchParams.get('path')==='/'&&response.headers.get('content-type')?.includes('text/html');
 if(response.status!==200||!html)return response;
 const source=await response.text();
 if(html&&(source.includes('/assets/agent-reference-v2134.js')||!source.includes('/zplay-player-20261119-play-now-r1/player-app.mjs')))return new Response(source,{status:response.status,statusText:response.statusText,headers:response.headers});
 const headers=new Headers(response.headers);for(const key of ['content-length','content-encoding','etag'])headers.delete(key);headers.set('cache-control',html?'private, no-store':'public, max-age=60');headers.set('x-superwin-services',REVISION);
 const body=html?source.replace(/<\/head>/i,'<script type="module" src="/csa-assets-r3/player-services.mjs?v='+REVISION+'"></script></head>'):source+"\nimport {installPlayerServices} from '/csa-assets-r3/player-services.mjs?v="+REVISION+"';\ninstallPlayerServices();\n";
 return new Response(body,{status:response.status,headers});
}};}
