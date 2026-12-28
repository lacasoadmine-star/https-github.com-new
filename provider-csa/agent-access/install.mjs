// Transform only the reviewed Agent presentation entry. Preserve the original
// round-control entry point, other modules, private panels and service bindings.
import {createHash} from 'node:crypto';
export function install(entry){
 const digest=createHash('sha256').update(entry).digest('hex');
 if(digest!=='a9617bd2df04241e983dee76567eeef14a6566849f037353fe8400c7400d4179')throw Error('Review the active Agent entry first');
 const start='export default {async fetch(request,env,ctx){';
 const anchor=" for(const k of ['etag','content-length','content-encoding'])headers.delete(k);";
 return "import {agentScope} from './agent-scope.mjs';\nimport {applyAccess} from './agent-access.mjs';\n"+
  entry.replace(start,start+"\n if(request.method==='POST'){const denial=await agentScope(request,env);if(denial)return denial}")
       .replace(anchor," if(headers.has('x-sw-workspace')){try{source=applyAccess(source);headers.set('x-sw-agent-access','v1')}catch{console.warn('Agent access UI mismatch')}}\n"+anchor);
}
