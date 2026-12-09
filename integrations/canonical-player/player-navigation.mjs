// Only the existing public Worker entry needs this bridge. The zone routes
// handle the other aliases. Keep live API, asset and heartbeat requests exact.
export const LEGACY_PLAYER_HOST='superwin-player.apdiy61.workers.dev';
export function canonicalNavigation(previous){
 return {...previous,async fetch(request,env,ctx){
  const url=new URL(request.url);
  // Identity probes inherit the original browser Accept header. An API read
  // remains an API read even when that header contains text/html.
  if(url.pathname.startsWith('/api/')||url.pathname==='/_player/presence')return previous.fetch(request,env,ctx);
  const ordinary=['GET','HEAD'].includes(request.method)&&(
   url.pathname==='/'||/^\/games\//.test(url.pathname)||['/en','/en/','/robots.txt','/sitemap.xml','/site.webmanifest'].includes(url.pathname)||
   request.headers.get('sec-fetch-dest')==='document'||/text\/html/i.test(request.headers.get('accept')||'')
  );
  const transfer=url.pathname.startsWith('/_player/session-transfer/');
  const explicitPlay=request.method==='POST'&&/^\/games\/csa_[a-z0-9_-]{1,64}$/.test(url.pathname);
  if(url.hostname===LEGACY_PLAYER_HOST&&(ordinary||transfer||explicitPlay))return env.PLAYER_CANONICAL_ROUTER.fetch(request);
  return previous.fetch(request,env,ctx);
 }};
}
