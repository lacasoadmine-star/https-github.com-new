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
 // The restored Player aliases use the same existing support endpoint on superwinn.net.
 // Permit only that exact endpoint for these Player documents; retain every other CSP directive.
 if(['https://superwin-player.apdiy61.workers.dev','https://nextwin.superwinn.net'].includes(url.origin)){
  const policy=headers.get('content-security-policy'),endpoint='https://superwinn.net/telegram/answer';
  if(policy)headers.set('content-security-policy',policy.replace(/(^|;)(\s*connect-src\s+)([^;]*)/i,(part,prefix,directive,sources)=>sources.trim().split(/\s+/).includes(endpoint)?part:prefix+directive+sources.trimEnd()+' '+endpoint));
 }
 let metadata='';
 if(!/<link\b[^>]*rel=["']canonical["']/i.test(source))metadata+='<link rel="canonical" href="https://superwinn.net/">';
 if(!/<meta\b[^>]*property=["']og:site_name["']/i.test(source))metadata+='<meta property="og:site_name" content="Superwin">';
 if(!/<meta\b[^>]*name=["']description["']/i.test(source))metadata+='<meta name="description" content="Superwin games, Player account, ETB wallet and support.">';
 if(!/"@type"\s*:\s*"WebSite"/.test(source))metadata+='<script type="application/ld+json">'+JSON.stringify({'@context':'https://schema.org','@type':'WebSite',name:'Superwin',url:'https://superwinn.net/'})+'</script>';
 const body=source.replace(/<\/head>/i,metadata+'<script type="module" src="/csa-assets-r3/player-services.mjs?v='+REVISION+'"></script></head>');
 return new Response(body,{status:response.status,headers});
}};}
