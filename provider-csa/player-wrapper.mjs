// Keep the large historical module package intact. Presentation work runs on its service binding.
export function installStudioGames(previous){
 const retained=Object.fromEntries(Object.entries(previous).map(([k,v])=>[k,typeof v==='function'?v.bind(previous):v]));
 return {...retained,async fetch(request,env,ctx){
  const path=new URL(request.url).pathname,service=env.STUDIO_GAMES;
  if(/^\/api\/(?:agent-withdrawal-(?:request|lookup|settle)|withdrawal-code-ticket)$/.test(path)||env.PORTAL==='player'&&(/^\/api\/(?:history$|csa\/)/.test(path)||/^\/(?:csa-assets-r[23]\/|games\/csa_|provider-games(?:\/|$))/.test(path)))return service.fetch(request);
  const response=await previous.fetch(request,env,ctx);
  if(request.method==='GET'&&response.status===200&&(path==='/'||path==='/assets/agent-reference-v2134.js'||/^\/zplay-player-20261119-play-now-r1\/(?:lobby|player-app)\.mjs$/.test(path))){
   try{const headers=new Headers(response.headers);headers.delete('content-length');headers.delete('content-encoding');const patched=await service.fetch(new Request(new URL('/_csa/presentation?path='+encodeURIComponent(path),request.url),{method:'POST',headers,body:await response.clone().text()}));if(patched.ok)return patched;}catch{}
  }
  return response;
 }};
}
