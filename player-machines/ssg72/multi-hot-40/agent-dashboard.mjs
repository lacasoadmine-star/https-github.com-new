export const M40_AGENT_DASHBOARD_CSS='.m40-agent-release{display:flex;align-items:center;justify-content:space-between;gap:16px;margin:16px 0;padding:18px;background:#fff;border:1px solid #d9e0e6;border-radius:12px;color:#18212a}.m40-agent-release h2{display:flex;align-items:center;gap:10px;margin:0;font-size:18px}.m40-agent-release .m40-agent-new{font-size:11px;font-weight:800;padding:3px 7px;border-radius:5px;background:#087f5b;color:#fff}.m40-agent-release p{margin:6px 0 0;color:#5c6773}.m40-agent-release a{display:inline-block;padding:10px 16px;border-radius:7px;background:#087f5b;color:#fff;text-decoration:none;font-weight:700}@media(max-width:520px){.m40-agent-release{align-items:flex-start;flex-direction:column}.m40-agent-release a{align-self:stretch;text-align:center}}';

// Only the observed live Agent Dashboard receives an additive release tile.
// No account APIs, balances, report rows or React-managed metrics are modified.
export function installM40AgentDashboard({canonicalPlayerOrigin,document=globalThis.document,
 fetcher=globalThis.fetch,MutationObserver=globalThis.MutationObserver,
 setIntervalFn=globalThis.setInterval,clearIntervalFn=globalThis.clearInterval,pollMs=30000}={}){
 const id='ssg72_multi_hot_40_v1',launch=canonicalPlayerOrigin+'/games/'+id;
 if(!['https://play.superwinn.net','https://superwin-player.apdiy61.workers.dev'].includes(canonicalPlayerOrigin))throw Error('M40_AGENT_PLAYER_ORIGIN');
 let disposed=false,activeGrid=null,tile=null,timer=null,generation=0,pendingGeneration=null,eligible=false,queued=false;
 function dashboardGrid(){
  for(const title of document.querySelectorAll('.app.agent .page-heading > h1')){
   const grid=title.parentElement.nextElementSibling;
   if(title.textContent.trim()==='Dashboard'&&grid?.matches('.metric-grid'))return grid;
  }
  return null;
 }
 function removeTile(){tile?.remove();tile=null;}
 function render(){
  if(!eligible||!activeGrid?.isConnected){removeTile();return;}
  if(tile?.isConnected)return;
  tile=document.createElement('section');tile.className='m40-agent-release';tile.dataset.m40AgentRelease=id;tile.setAttribute('aria-label','New Multi Hot 40 machine');
  const text=document.createElement('div'),heading=document.createElement('h2'),badge=document.createElement('span'),description=document.createElement('p'),link=document.createElement('a');
  heading.append(document.createTextNode('Multi Hot 40 '));badge.className='m40-agent-new';badge.textContent='NEW';heading.append(badge);
  description.textContent='Open the new machine in the Player portal.';text.append(heading,description);
  link.href=launch;link.textContent='Open game';link.dataset.m40GameId=id;
  tile.append(text,link);activeGrid.insertAdjacentElement('afterend',tile);
 }
 async function refresh(token=generation){
  if(disposed||!activeGrid||pendingGeneration===token)return;
  pendingGeneration=token;
  try{
   const response=await fetcher('/api/m40-agent-release',{method:'GET',credentials:'omit',cache:'no-store',headers:{accept:'application/json'}});
   const data=response.ok?await response.json():null;
   if(disposed||token!==generation)return;
   eligible=data?.eligible===true&&data.id===id&&data.launchUrl===launch;render();
  }catch{if(!disposed&&token===generation){eligible=false;render();}}
  finally{if(pendingGeneration===token)pendingGeneration=null;}
 }
 function reconcile(){
  if(disposed)return;
  const grid=dashboardGrid();
  if(grid!==activeGrid){generation++;activeGrid=grid;eligible=false;removeTile();if(timer!==null)clearIntervalFn(timer);timer=null;
   if(grid){void refresh();timer=setIntervalFn(()=>void refresh(),pollMs);}
  }else render();
 }
 const observer=new MutationObserver(()=>{if(!queued&&!disposed){queued=true;queueMicrotask(()=>{queued=false;reconcile();});}});
 observer.observe(document.documentElement,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:['class']});reconcile();
 return Object.freeze({refresh:()=>refresh(),dispose(){if(disposed)return;disposed=true;generation++;observer.disconnect();if(timer!==null)clearIntervalFn(timer);removeTile();}});
}

export function buildM40AgentDashboardSource({canonicalPlayerOrigin}={}){
 if(!['https://play.superwinn.net','https://superwin-player.apdiy61.workers.dev'].includes(canonicalPlayerOrigin))throw Error('M40_AGENT_PLAYER_ORIGIN');
 return '('+installM40AgentDashboard.toString()+')({canonicalPlayerOrigin:'+JSON.stringify(canonicalPlayerOrigin)+'});\n';
}
