import {patchAgentWorkspace,WORKSPACE_REVISION} from './ui.mjs';
import {workspaceCss} from './style.mjs';

// Read-only presentation layer. Every API, login, financial and game request is
// forwarded to the exact existing Worker without cloning or rewriting its body.
export function installAgentWorkspace(previous) {
  return {...previous,async fetch(request,env,ctx) {
    const response=await previous.fetch(request,env,ctx);
    const path=new URL(request.url).pathname;
    if(env.PORTAL!=='agent'||request.method!=='GET'||response.status!==200||!['/','/assets/agent-reference-v2134.js'].includes(path))return response;
    const source=await response.text();
    // Player-only injected resources return 404 on the Agent host.
    // Drop exactly these five dead tags, never Agent styles/scripts.
    const agentSource=path==='/'?source
      .replace(/<link\b[^>]*href=["'][^"']*\/csa-assets-r3\/(?:brand|dashboard-r3|withdrawal)\.css(?:\?[^"']*)?["'][^>]*>/gi,'')
      .replace(/<script\b[^>]*src=["'][^"']*\/csa-assets-r3\/(?:dashboard-r3|play-resume)\.mjs(?:\?[^"']*)?["'][^>]*>\s*<\/script>/gi,'')
      .replace(/<link\b[^>]*href=["'][^"']*\/csa-assets-r3\/(?:dashboard-r3|play-resume)\.mjs(?:\?[^"']*)?["'][^>]*>/gi,'')
      :source;
    const body=path==='/'?agentSource.replace('</head>','<style data-agent-workspace="'+WORKSPACE_REVISION+'">'+workspaceCss+'</style></head>').replace(/(\/assets\/agent-reference-v2134\.js)(?:\?[^"']*)?/,'$1?workspace='+WORKSPACE_REVISION):patchAgentWorkspace(source);
    const headers=new Headers(response.headers);
    for(const name of ['content-length','content-encoding','etag','last-modified'])headers.delete(name);
    headers.set('cache-control','private, no-store');headers.set('x-agent-workspace',WORKSPACE_REVISION);
    return new Response(body,{status:response.status,statusText:response.statusText,headers});
  }};
}
