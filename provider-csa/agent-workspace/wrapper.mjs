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
    const body=path==='/'?source.replace('</head>','<style data-agent-workspace="'+WORKSPACE_REVISION+'">'+workspaceCss+'</style></head>').replace(/(\/assets\/agent-reference-v2134\.js)(?:\?[^"']*)?/,'$1?workspace='+WORKSPACE_REVISION):patchAgentWorkspace(source);
    const headers=new Headers(response.headers);
    for(const name of ['content-length','content-encoding','etag','last-modified'])headers.delete(name);
    headers.set('cache-control','private, no-store');headers.set('x-agent-workspace',WORKSPACE_REVISION);
    return new Response(body,{status:response.status,statusText:response.statusText,headers});
  }};
}
