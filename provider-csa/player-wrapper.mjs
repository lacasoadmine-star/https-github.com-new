// All old module bodies and their exports remain unchanged. The added binding
// serves provider sessions/callbacks and presentation under the existing domain.
export function installStudioGames(previous){
 const retained=Object.fromEntries(Object.entries(previous).map(([k,v])=>[k,typeof v==='function'?v.bind(previous):v]));
 return {...retained,async fetch(request,env,ctx){
  const path=new URL(request.url).pathname;
  if(env.PORTAL==='player'&&(path.startsWith('/api/csa/')||path.startsWith('/csa-assets-r1/')||path==='/provider-games/'||path==='/provider-games'))return env.STUDIO_GAMES.fetch(request);
  const response=await previous.fetch(request,env,ctx);
  if(env.PORTAL!=='player'||request.method!=='GET'||path!=='/'||response.status!==200||!response.headers.get('content-type')?.includes('text/html'))return response;
  return new HTMLRewriter().on('head',{element(e){e.append('<link rel="stylesheet" href="/csa-assets-r1/lobby.css"><script type="module" src="/csa-assets-r1/lobby.mjs"></script>',{html:true});}}).transform(response);
 }};
}
