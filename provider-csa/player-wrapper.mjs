// All old module bodies and their exports remain unchanged. The added binding
// serves provider sessions/callbacks and presentation under the existing domain.
const LOBBY='/zplay-player-20261119-play-now-r1/lobby.mjs';
export function installStudioGames(previous){
 const retained=Object.fromEntries(Object.entries(previous).map(([k,v])=>[k,typeof v==='function'?v.bind(previous):v]));
 return {...retained,async fetch(request,env,ctx){
  const path=new URL(request.url).pathname;
  if(env.PORTAL==='player'&&(path.startsWith('/api/csa/')||path.startsWith('/csa-assets-r2/')||/^\/games\/csa_[a-z0-9_-]+\/?$/.test(path)||path==='/provider-games/'||path==='/provider-games'))return env.STUDIO_GAMES.fetch(request);
  const response=await previous.fetch(request,env,ctx);
  if(env.PORTAL==='player'&&request.method==='GET'&&path===LOBBY&&response.status===200){
   try{const source=await response.clone().text();const patched=await env.STUDIO_GAMES.fetch(new Request(new URL('/_csa/patch-dashboard',request.url),{method:'POST',body:source}));if(patched.ok)return patched;}catch{}return response;
  }
  if(env.PORTAL!=='player'||request.method!=='GET'||path!=='/'||response.status!==200||!response.headers.get('content-type')?.includes('text/html'))return response;
  return new HTMLRewriter().on('script[src]',{element(e){const src=e.getAttribute('src');try{if(new URL(src,request.url).pathname===LOBBY)e.setAttribute('src',LOBBY+'?csa=20261202-r2');}catch{}}}).transform(response);
 }};
}
