import {managementFinanceCss} from '../management-finance-20261214/ui.mjs';
import {financeCss} from '../enhancements-20261214/ui.mjs';
import {liveReferenceFontAssets} from './reference-assets.mjs';
import {wordmark} from './wordmark.mjs';
import {patchAgentWorkspace,WORKSPACE_REVISION,agentCreationCss} from './ui.mjs';
import {workspaceCss} from './style.mjs';

// Read-only presentation layer. Every API, login, financial and game request is
// forwarded to the exact existing Worker without cloning or rewriting its body.
export function installAgentWorkspace(previous) {
  return {...previous,async fetch(request,env,ctx) {
    const path=new URL(request.url).pathname;
    if(env.PORTAL==='agent'&&['GET','HEAD'].includes(request.method)) {
      const font=[...Object.values(liveReferenceFontAssets),wordmark].find(asset=>asset.path===path);
      if(font) {
        const bytes=Uint8Array.from(atob(font.base64),character=>character.charCodeAt(0));
        return new Response(request.method==='HEAD'?null:bytes,{headers:{'content-type':font.contentType,'content-length':String(bytes.byteLength),'cache-control':'public, max-age=31536000, immutable','x-content-type-options':'nosniff'}});
      }
    }
    const response=await previous.fetch(request,env,ctx);
    if(env.PORTAL!=='agent'||request.method!=='GET'||response.status!==200||!['/','/assets/agent-reference-v2134.js'].includes(path))return response;
    const source=await response.text();
    // Player-only injected resources return 404 on the Agent host.
    // Drop exactly these five dead tags, never Agent styles/scripts.
    const agentSource=path==='/'?source
      .replace(/<link\b[^>]*href=["'][^"']*\/csa-assets-r3\/(?:brand|dashboard-r3|withdrawal)\.css(?:\?[^"']*)?["'][^>]*>/gi,'')
      .replace(/<script\b[^>]*src=["'][^"']*\/csa-assets-r3\/(?:dashboard-r3|play-resume)\.mjs(?:\?[^"']*)?["'][^>]*>\s*<\/script>/gi,'')
      .replace(/<link\b[^>]*href=["'][^"']*\/csa-assets-r3\/(?:dashboard-r3|play-resume)\.mjs(?:\?[^"']*)?["'][^>]*>/gi,'')
      .replace(/<script\b[^>]*src=["'][^"']*\/_superwin-brand\.js(?:\?[^"']*)?["'][^>]*>\s*<\/script>/gi,'')
      :source;
    const body=path==='/'?agentSource.replace('</head>','<style data-agent-workspace="'+WORKSPACE_REVISION+'">'+workspaceCss+agentCreationCss+financeCss+managementFinanceCss+'</style></head>').replace(/(\/assets\/agent-reference-v2134\.js)(?:\?[^"']*)?/,'$1?workspace='+WORKSPACE_REVISION):patchAgentWorkspace(source);
    const headers=new Headers(response.headers);
    for(const name of ['content-length','content-encoding','etag','last-modified'])headers.delete(name);
    headers.set('cache-control','private, no-store');headers.set('x-agent-workspace',WORKSPACE_REVISION);
    return new Response(body,{status:response.status,statusText:response.statusText,headers});
  }};
}

