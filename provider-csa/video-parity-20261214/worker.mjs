import {patches,accountPatches,style,agentStyle} from './release/patches.mjs';
const revision='video-parity-20261214-r1';
const accountRevision='agent-account-actions-20261215';
export function patchPublicBundle(source){
 let next=source;
 for(const [before,after] of patches){if(next.split(before).length!==2)throw Error('PRESENTATION_SOURCE_CHANGED');next=next.replace(before,()=>after);}
 const matchesAccountSource=accountPatches.every(([before])=>next.split(before).length===2);
 const css=matchesAccountSource?style+agentStyle:style;
 const install=`{const id=${JSON.stringify(revision)};if(!document.getElementById(id)){const s=document.createElement('style');s.id=id;s.textContent=${JSON.stringify(css)};document.head.append(s);}}\n`;
 if(!matchesAccountSource)return install+next;
 for(const [before,after] of accountPatches)next=next.replace(before,()=>after);
 return install+next+'\n/* '+accountRevision+' */\n';
}
export default {async fetch(request,env){
 const url=new URL(request.url);
 if(!['agentsystem.superwinn.net','agent.superwinn.net'].includes(url.hostname)||url.pathname!=='/assets/agent-reference-v2134.js'||!['GET','HEAD'].includes(request.method))return new Response(null,{status:404});
 const headers=new Headers(request.headers);for(const name of ['if-none-match','if-modified-since','range'])headers.delete(name);
 const response=await env.AGENT_ORIGIN.fetch(new Request(request.url,{method:'GET',headers,redirect:'manual'}));
 if(response.status!==200)return response;
 const source=await response.text();let body=source,applied=false;
 try{body=patchPublicBundle(source);applied=true;}catch{console.warn(JSON.stringify({event:'presentation_source_changed'}));}
 const out=new Headers(response.headers);for(const name of ['content-length','content-encoding','etag','last-modified'])out.delete(name);
 out.set('cache-control','private, no-store');out.set('content-type','application/javascript; charset=utf-8');out.set('x-content-type-options','nosniff');out.set('x-sw-presentation',applied?revision:'unchanged');
 if(body.endsWith('/* '+accountRevision+' */\n'))out.set('x-sw-agent-actions',accountRevision);
 return new Response(request.method==='HEAD'?null:body,{status:200,headers:out});
}};
