/**
 * SUPERWIN public entrance SEO bridge.
 *
 * Routes only exact subdomain homepages and the isolated brand JS/QA paths.
 * Proxies existing Player or Agent Worker using the ORIGINAL Request, so
 * cookies, authorization, Cloudflare client metadata, origin and method stay
 * unchanged. It never handles /api, /games, wallet, or session endpoints.
 *
 * Rollback: delete the newly installed exact Cloudflare routes only.
 */
import {identityResponse} from './identity.mjs';
const MAIN='https://superwinn.net/';
const QA_PATH='/_qa/superwin-brand-20261207';
const SCRIPT_PATH='/_superwin-brand.js';
const ICON='/favicon.png';
const ICON_BASE64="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";
const SCOPES=new Map([
 ['play.superwinn.net',{binding:'PLAYER',canonical:MAIN,label:'Player Games'}],
 ['nextwin.superwinn.net',{binding:'PLAYER',canonical:MAIN,label:'Player Games'}],
 ['www.superwinn.net',{binding:'PLAYER',canonical:MAIN,label:'Player Games'}],
 ['agentsystem.superwinn.net',{binding:'AGENT',canonical:'https://agentsystem.superwinn.net/',label:'Agent System'}],
 ['agent.superwinn.net',{binding:'AGENT',canonical:'https://agentsystem.superwinn.net/',label:'Agent System'}],
]);
const CLIENT="(()=>{'use strict';\nconst host=location.hostname;\nif(host!=='agentsystem.superwinn.net'&&host!=='agent.superwinn.net')return;\nif(location.pathname!=='/'&&location.pathname!=='/_qa/superwin-brand-20261207')return;\nconst title='Superwin Agent System';\nfunction update(){\n if(document.title!==title)document.title=title;\n const brand=document.querySelector('header.agent-login-brand b');\n if(brand&&brand.textContent.trim()==='superwinn.net')brand.textContent='Superwin';\n return !!brand;\n}\nupdate();\nif(document.readyState==='loading')document.addEventListener('DOMContentLoaded',update,{once:true});\naddEventListener('pageshow',update,{passive:true});\nif(!document.querySelector('header.agent-login-brand b')&&typeof MutationObserver==='function'){\n const mount=new MutationObserver(()=>{if(update())mount.disconnect()});\n mount.observe(document.documentElement,{childList:true,subtree:true});\n setTimeout(()=>mount.disconnect(),5000);\n}\nconst node=document.querySelector('title');\nif(node&&typeof MutationObserver==='function'){\n const observer=new MutationObserver(()=>{if(document.title!==title)document.title=title;});\n observer.observe(node,{childList:true,characterData:true,subtree:true});\n}\n})();";
const escapeHTML=s=>String(s).replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;');
function metadata(cfg,host){
 const isAgent=cfg.binding==='AGENT';
 const title=isAgent?'Superwin Agent System':'Superwin';
 const description=isAgent?
  'Superwin Agent System: secure sign-in for authorized staff and account management.':
  'Superwin Player Games: browse casino games, explore studios and securely access your ETB account.';
 const jsonld=JSON.stringify({'@context':'https://schema.org','@type':'WebSite',name:'Superwin',url:cfg.canonical});
 const parts=[
  '<meta name="description" content="'+escapeHTML(description)+'">',
  '<meta property="og:site_name" content="Superwin">',
  '<meta property="og:type" content="website">',
  '<meta property="og:title" content="'+escapeHTML(title)+'">',
  '<meta property="og:description" content="'+escapeHTML(description)+'">',
  '<meta property="og:url" content="'+escapeHTML(cfg.canonical)+'">',
  '<link rel="canonical" href="'+escapeHTML(cfg.canonical)+'">',
  '<link rel="icon" href="'+ICON+'" type="image/png" sizes="96x96">',
  isAgent?'<meta name="robots" content="noindex, nofollow">':'<script type="application/ld+json">'+jsonld+'</script>',
 ];
 if(isAgent)parts.push('<script defer src="'+SCRIPT_PATH+'?v=20261208-r19"></script>');
 return parts.join('');
}
export default{
 async fetch(request,env){
  const url=new URL(request.url);
  const scope=SCOPES.get(url.hostname);
  if(!scope)return new Response('Not found',{status:404});
  const svc=scope.binding==='AGENT'?env.AGENT:env.PLAYER;
  if(!svc||typeof svc.fetch!=='function')
   return new Response('Temporary configuration unavailable',{status:503,headers:{'cache-control':'no-store'}});
  const read=request.method==='GET'||request.method==='HEAD';
  if(read&&url.pathname===ICON){
   const bytes=Uint8Array.from(atob(ICON_BASE64),c=>c.charCodeAt(0));
   return new Response(request.method==='HEAD'?null:bytes,{status:200,headers:{'content-type':'image/png','cache-control':'public, max-age=3600','x-content-type-options':'nosniff'}});
  }
  if(read&&url.pathname===SCRIPT_PATH){
   return new Response(request.method==='HEAD'?null:CLIENT,{status:200,
     headers:{'content-type':'application/javascript; charset=utf-8','cache-control':'public, max-age=300','x-content-type-options':'nosniff'}});
  }
  if(!read||!(url.pathname==='/'||url.pathname===QA_PATH))return svc.fetch(request);
  // The QA route requests the original homepage without changing other
  // routes. The public root route forwards its original Request unchanged.
  const upstream=url.pathname===QA_PATH?new Request(url.origin+'/',request):request;
  const origin=await svc.fetch(upstream);
  if(request.method==='HEAD'||origin.status!==200||
   !/^text\/html(?:;|$)/i.test(origin.headers.get('content-type')||''))return origin;
  const title=scope.binding==='AGENT'?'Superwin Agent System':'Superwin';
  return identityResponse(origin,{title,extra:metadata(scope,url.hostname),privatePortal:scope.binding==='AGENT'});
 }
};

