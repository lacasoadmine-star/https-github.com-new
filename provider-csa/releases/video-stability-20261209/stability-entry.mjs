// Retain Provider 134 in full. Only its top-level provider-return fallback
// returns the browser to the existing lobby. No grant or money is changed.
import retained from './player-services/entry.mjs';
export * from './player-services/entry.mjs';
const revision='return-recovery-20261209-r1';
const oldScript='/csa-assets-r3/play-exit.mjs?v=unified-back-20261206-r8';
const newScript='/csa-assets-r3/play-exit.mjs?v='+revision;
const oldFallback="else document.body.dataset.returned = 'true';";
const newFallback="else location.replace('/?view=games');";
export default {...retained,async fetch(request,env,ctx){
 const response=await retained.fetch(request,env,ctx);
 if(request.method!=='GET'||response.status!==200)return response;
 const path=new URL(request.url).pathname;
 if(path!=='/api/csa/play-exit'&&!/^\/csa-assets-r[23]\/play-exit\.mjs$/.test(path))return response;
 const body=await response.text();
 const next=path==='/api/csa/play-exit'?body.replace(oldScript,newScript):body.replace(oldFallback,newFallback);
 const headers=new Headers(response.headers);
 headers.delete('content-length');headers.delete('etag');headers.set('cache-control','no-store');
 return new Response(next,{status:response.status,statusText:response.statusText,headers});
}};
