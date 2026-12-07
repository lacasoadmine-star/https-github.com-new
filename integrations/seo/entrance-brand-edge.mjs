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
const MAIN='https://superwinn.net/';
const QA_PATH='/_qa/superwin-brand-20261207';
const SCRIPT_PATH='/_superwin-brand.js';
const ICON=MAIN+'favicon.png';
const SCOPES=new Map([
 ['play.superwinn.net',{binding:'PLAYER',canonical:MAIN,label:'Player Games'}],
 ['nextwin.superwinn.net',{binding:'PLAYER',canonical:MAIN,label:'Player Games'}],
 ['www.superwinn.net',{binding:'PLAYER',canonical:MAIN,label:'Player Games'}],
 ['agentsystem.superwinn.net',{binding:'AGENT',canonical:'https://agentsystem.superwinn.net/',label:'Agent System'}],
 ['agent.superwinn.net',{binding:'AGENT',canonical:'https://agentsystem.superwinn.net/',label:'Agent System'}],
]);
const CLIENT="(()=>{'use strict';\nconst host=location.hostname;\nif(host!=='agentsystem.superwinn.net'&&host!=='agent.superwinn.net')return;\nif(location.pathname!=='/'&&location.pathname!=='/_qa/superwin-brand-20261207')return;\nconst title='Superwin | Agent System';\nfunction update(){\n if(document.title!==title)document.title=title;\n const brand=document.querySelector('header.agent-login-brand b');\n if(brand&&brand.textContent.trim()==='superwinn.net')brand.textContent='Superwin';\n return !!brand;\n}\nupdate();\nif(document.readyState==='loading')document.addEventListener('DOMContentLoaded',update,{once:true});\naddEventListener('pageshow',update,{passive:true});\nif(!document.querySelector('header.agent-login-brand b')&&typeof MutationObserver==='function'){\n const mount=new MutationObserver(()=>{if(update())mount.disconnect()});\n mount.observe(document.documentElement,{childList:true,subtree:true});\n setTimeout(()=>mount.disconnect(),5000);\n}\nconst node=document.querySelector('title');\nif(node&&typeof MutationObserver==='function'){\n const observer=new MutationObserver(()=>{if(document.title!==title)document.title=title;});\n observer.observe(node,{childList:true,characterData:true,subtree:true});\n}\n})();";
const escapeHTML=s=>String(s).replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;');
function metadata(cfg,host){
 const isAgent=cfg.binding==='AGENT';
 const title='Superwin | '+cfg.label;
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
  '<script type="application/ld+json">'+jsonld+'</script>',
 ];
 if(isAgent)parts.push('<script defer src="'+SCRIPT_PATH+'?v=20261207-r2"></script>');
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
  const title='Superwin | '+scope.label;
  return new HTMLRewriter()
   .on('title',{element(e){e.setInnerContent(title);}})
   .on('head',{element(e){e.append(metadata(scope,url.hostname),{html:true});}})
   .transform(origin);
 }
};
