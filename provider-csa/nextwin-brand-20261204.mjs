export const BRAND_VERSION='nextwin-name-url-20261204-r1';
export const BRAND_SCRIPT_PATH='/csa-assets-r3/nextwin-labels-20261204.mjs';
export const BRAND_ICON_PATH='/csa-assets-r3/nextwin-icon-20261204.svg';
export const BRAND_ICON='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="15" fill="#081b2b"/><path d="M15 46V18h8l18 18V18h8v28h-8L23 28v18z" fill="#27d681"/></svg>';
export const BRAND_CLIENT=String.raw`const sourceHosts=new Set(['superwin-player.apdiy61.workers.dev','play.superwinn.net','superwinn.net','www.superwinn.net']);
const isAlias=location.hostname==='nextwin.superwinn.net';
if(sourceHosts.has(location.hostname)){const target=new URL(location.href);target.host='nextwin.superwinn.net';if(target.pathname==='/')target.pathname='/en/';location.replace(target.href);}
function update(){
 const view=new URL(location.href).searchParams.get('view');
 document.title=view==='games'||/^\/games\//.test(location.pathname)?'Nextwin games':view==='casino'?'Nextwin-casino':'Nextwin.bet';
 for(const node of document.querySelectorAll('.csa-home-telegram'))if(node.getAttribute('aria-label')==='Nextwin Telegram bot')node.setAttribute('aria-label','Nextwin.bet Telegram');
 if(isAlias)for(const link of document.querySelectorAll('a[href]')){
  let target;try{target=new URL(link.getAttribute('href'),location.href);}catch{continue;}
  if(target.protocol==='https:'&&sourceHosts.has(target.hostname)&&!target.username&&!target.password){
   target.protocol=location.protocol;target.host=location.host;link.setAttribute('href',target.href);
  }
 }
}
let frame=0;function schedule(){if(!frame)frame=requestAnimationFrame(()=>{frame=0;update();});}
update();new MutationObserver(schedule).observe(document.body,{childList:true,subtree:true});
for(const event of ['popstate','hashchange','pageshow'])addEventListener(event,schedule);
`;
export function brandAsset(request){
 const path=new URL(request.url).pathname,body=path===BRAND_SCRIPT_PATH?BRAND_CLIENT:path===BRAND_ICON_PATH?BRAND_ICON:null;
 if(body===null)return null;
 if(!['GET','HEAD'].includes(request.method))return new Response('Method not allowed',{status:405});
 return new Response(request.method==='HEAD'?null:body,{headers:{'content-type':path===BRAND_SCRIPT_PATH?'application/javascript; charset=utf-8':'image/svg+xml','cache-control':'public, max-age=31536000, immutable','x-content-type-options':'nosniff'}});
}
export function brandHtml(source){
 if(typeof source!=='string')throw Error('HTML_REQUIRED');
 if(source.includes('data-nextwin-name-url="20261204-r1"'))return source;
 const tags='<meta data-nextwin-name-url="20261204-r1" name="application-name" content="Nextwin.bet"><meta property="og:site_name" content="Nextwin.bet"><link rel="icon" type="image/svg+xml" href="'+BRAND_ICON_PATH+'"><script type="module" src="'+BRAND_SCRIPT_PATH+'"></script>';
 return source.replace(/<title>[\s\S]*?<\/title>/i,'<title>Nextwin.bet</title>').replace('</head>',tags+'</head>');
}
export async function brandedResponse(response){
 if(!response.ok||!response.headers.get('content-type')?.includes('text/html'))return response;
 const headers=new Headers(response.headers);for(const key of['content-encoding','content-length','etag','last-modified'])headers.delete(key);
 headers.set('cache-control','private, no-store');headers.set('x-nextwin-brand',BRAND_VERSION);
 return new Response(brandHtml(await response.text()),{status:response.status,statusText:response.statusText,headers});
}
export function installBrand(previous){
 return {...previous,async fetch(request,env,ctx){
  const asset=brandAsset(request);if(asset)return asset;
  const response=await previous.fetch(request,env,ctx),url=new URL(request.url);
  return request.method==='POST'&&url.pathname==='/_csa/presentation'&&url.searchParams.get('path')==='/'?brandedResponse(response):response;
 }};
}
