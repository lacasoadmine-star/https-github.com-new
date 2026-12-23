// Patch the freshly downloaded active Agent Worker instead of rebuilding its
// older five-Worker release. The caller retains the active deployment metadata.
export function patchOwnerPlanWorker(active,planningUi){
 const ui='enhancements-20261214/ui.mjs',workspace='agent-workspace/ui.mjs';
 const pending=' const pending=m.useRef(new Map()),running=m.useRef(new Set()),[working,setWorking]=m.useState({});';
 const treasury=" owner&&data.treasury&&AWEl('section',{'aria-label':'Treasury and profit allocation'},";
 const start=planningUi.indexOf(' const planRead=');
 const end=planningUi.indexOf(pending,start);
 if(start<0||end<start)throw Error('OWNER_PLANNING_SOURCE_REQUIRED');
 const insert=planningUi.slice(start,end),modules={...active};
 const replace=(source,anchor,value)=>{
  if(typeof source!=='string'||source.split(anchor).length!==2)throw Error('ACTIVE_AGENT_ANCHOR_CHANGED');
  return source.replace(anchor,()=>value);
 };
 if(modules[ui]?.includes('Owner Round & Financial Planning'))throw Error('OWNER_PLANNING_ALREADY_PRESENT');
 modules[ui]=replace(modules[ui],pending,insert+pending);
 modules[ui]=replace(modules[ui],treasury,' planSection,\n'+treasury);
 const revision=/export const WORKSPACE_REVISION = '[^']+';/g;
 if(typeof modules[workspace]!=='string'||[...modules[workspace].matchAll(revision)].length!==1)throw Error('ACTIVE_AGENT_REVISION_CHANGED');
 modules[workspace]=modules[workspace].replace(revision,"export const WORKSPACE_REVISION = 'superwin-owner-plan-20261223-r2';");
 const changed=Object.keys(active).filter(k=>modules[k]!==active[k]);
 if(changed.length!==2||changed.some(k=>![ui,workspace].includes(k)))throw Error('UNEXPECTED_AGENT_CHANGE');
 return{modules,changed};
}
