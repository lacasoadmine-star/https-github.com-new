import {buildM40AgentDashboardSource,M40_AGENT_DASHBOARD_CSS} from './agent-dashboard.mjs';

export const M40_AGENT_ID='ssg72_multi_hot_40_v1';
// play.superwinn.net is mapped to the Player Worker, but its checked public model
// response was not JSON. The existing Workers origin returned the exact model.
export const M40_CANONICAL_PLAYER_ORIGIN='https://superwin-player.apdiy61.workers.dev';
export const M40_AGENT_PINS=Object.freeze({mathVersion:'m40-own-9674275995-v1',engineVersion:'ssg72-m40-strip24-20261201-v1',mathSha256:'c21127c7cbf735a425729f63b5bb649802401a06d83956e383124b1f704fd9a4'});
export const M40_AGENT_SCRIPT_PATH='/assets/m40-agent-dashboard-20261201-r1.mjs';
export const M40_AGENT_STYLE_PATH='/assets/m40-agent-dashboard-20261201-r1.css';
const allowedOrigins=['https://play.superwinn.net',M40_CANONICAL_PLAYER_ORIGIN];
const ownCsp="default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'";
function checkOrigin(origin){if(!allowedOrigins.includes(origin))throw Error('M40_AGENT_PLAYER_ORIGIN');return origin;}
export function m40AgentModelEligible(model){return model?.id===M40_AGENT_ID&&model.enabled===true&&Object.entries(M40_AGENT_PINS).every(([key,value])=>model[key]===value);}

export function adaptM40AgentConfig(config,{canonicalPlayerOrigin=M40_CANONICAL_PLAYER_ORIGIN,oldM40Id='multihot40_native'}={}){
 checkOrigin(canonicalPlayerOrigin);
 if(!config||!Array.isArray(config.games))return config;
 if(!['multihot40_native','fresh_multihot40'].includes(oldM40Id))throw Error('M40_AGENT_OLD_ID');
 const descriptor={id:M40_AGENT_ID,name:'Multi Hot 40',type:'native',enabled:true,available:true,isNew:true,badge:'NEW',currency:'ETB',route:'/games/'+M40_AGENT_ID,launchUrl:canonicalPlayerOrigin+'/games/'+M40_AGENT_ID,...M40_AGENT_PINS};
 let replaced=false;const games=[];
 for(const game of config.games){
  if(game?.id===oldM40Id||game?.id===M40_AGENT_ID){if(!replaced){games.push(descriptor);replaced=true;}}
  else games.push(game);
 }
 if(!replaced)games.push(descriptor);
 return {...config,games};
}

function changedHeaders(response,{html=false}={}){
 const headers=new Headers(response.headers);
 for(const key of ['content-length','content-encoding','etag','last-modified'])headers.delete(key);
 headers.set('cache-control','no-store');headers.set('x-superwin-m40-agent','additive-r1');
 return headers;
}

export function installM40Agent(previous,{canonicalPlayerOrigin=M40_CANONICAL_PLAYER_ORIGIN,oldM40Id='multihot40_native',fetchPublic=fetch,metadataTimeoutMs=3000}={}){
 if(typeof previous?.fetch!=='function'||typeof fetchPublic!=='function')throw Error('M40_AGENT_PREVIOUS_WORKER');
 checkOrigin(canonicalPlayerOrigin);
 const metadataUrl=canonicalPlayerOrigin+'/api/slots/games/'+M40_AGENT_ID,launchUrl=canonicalPlayerOrigin+'/games/'+M40_AGENT_ID;
 const dashboardSource=buildM40AgentDashboardSource({canonicalPlayerOrigin}),pending=new WeakMap();
 async function eligible(env){
  const binding=typeof env?.M40_PLAYER?.fetch==='function'?env.M40_PLAYER:null;
  const key=binding||fetchPublic,read=binding?binding.fetch.bind(binding):fetchPublic;
  if(pending.has(key))return pending.get(key);
  const task=(async()=>{const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),metadataTimeoutMs);
   try{const response=await read(metadataUrl,{method:'GET',redirect:'error',credentials:'omit',headers:{accept:'application/json'},signal:controller.signal});return response.status===200&&m40AgentModelEligible(await response.json());}catch{return false;}finally{clearTimeout(timeout);}
  })();pending.set(key,task);
  try{return await task;}finally{if(pending.get(key)===task)pending.delete(key);}
 }
 async function fetch(request,env,ctx){
  const path=new URL(request.url).pathname,safe=request.method==='GET'||request.method==='HEAD';
  if(safe&&(path===M40_AGENT_SCRIPT_PATH||path===M40_AGENT_STYLE_PATH)){
   const js=path===M40_AGENT_SCRIPT_PATH;return new Response(request.method==='HEAD'?null:js?dashboardSource:M40_AGENT_DASHBOARD_CSS,{headers:{'content-type':js?'application/javascript; charset=utf-8':'text/css; charset=utf-8','cache-control':'public, max-age=31536000, immutable','content-security-policy':ownCsp,'x-content-type-options':'nosniff'}});
  }
  if(safe&&path==='/api/m40-agent-release')return new Response(request.method==='HEAD'?null:JSON.stringify({id:M40_AGENT_ID,name:'Multi Hot 40',eligible:await eligible(env),launchUrl}),{headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'}});
  if(safe&&path==='/games/'+M40_AGENT_ID&&await eligible(env))return new Response(null,{status:302,headers:{location:launchUrl,'cache-control':'no-store'}});
  const response=await previous.fetch.call(previous,request,env,ctx);
  if(request.method==='GET'&&path==='/api/config'&&response.status===200){
   try{if(!await eligible(env))return response;const config=await response.clone().json(),next=adaptM40AgentConfig(config,{canonicalPlayerOrigin,oldM40Id});
    if(next===config)return response;const headers=changedHeaders(response);headers.set('content-type','application/json; charset=utf-8');return new Response(JSON.stringify(next),{status:response.status,statusText:response.statusText,headers});
   }catch{return response;}
  }
  if(request.method==='GET'&&path==='/'&&response.status===200&&response.headers.get('content-type')?.includes('text/html')){
   try{let html=await response.clone().text();if(!html.includes('</head>')||html.includes(M40_AGENT_SCRIPT_PATH))return response;
    html=html.replace('</head>','<link rel="stylesheet" href="'+M40_AGENT_STYLE_PATH+'"><script type="module" src="'+M40_AGENT_SCRIPT_PATH+'"></script></head>');
    return new Response(html,{status:response.status,statusText:response.statusText,headers:changedHeaders(response,{html:true})});
   }catch{return response;}
  }
  return response;
 }
 const descriptors=Object.getOwnPropertyDescriptors(previous),prior=descriptors.fetch||{};
 descriptors.fetch={configurable:prior.configurable??true,enumerable:prior.enumerable??true,writable:prior.writable??true,value:fetch};
 return Object.create(Object.getPrototypeOf(previous),descriptors);
}

export function buildM40AgentEntry({previousModule,runtimeModule='./agent-integration.mjs',canonicalPlayerOrigin=M40_CANONICAL_PLAYER_ORIGIN,oldM40Id='multihot40_native'}={}){
 const modulePath=value=>{if(typeof value!=='string'||!/^\.\.?\/[a-zA-Z0-9_./-]+\.(?:mjs|js)$/.test(value))throw Error('M40_AGENT_VERIFIED_MODULE_REQUIRED');return JSON.stringify(value);};
 checkOrigin(canonicalPlayerOrigin);
 return 'import previous from '+modulePath(previousModule)+';export * from '+modulePath(previousModule)+';import {installM40Agent} from '+modulePath(runtimeModule)+';export default installM40Agent(previous,'+JSON.stringify({canonicalPlayerOrigin,oldM40Id})+');\n';
}
